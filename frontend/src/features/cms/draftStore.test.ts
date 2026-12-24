import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import type { ItemDoc } from './api';
import { changed, draftOf, merge, same } from './draft';
import { DraftStore, IDLE_MS, LONGEST_MS, RETRY_MS, type Left, type SaveBody } from './draftStore';

const doc = (rev: number, fields: Record<string, unknown> = {}, more: Partial<ItemDoc> = {}): ItemDoc => ({
  kind: 'news', id: 'news-a', workflow: 'draft', updatedAt: '2026-12-23T10:00:00Z', rev, nextStates: [], relations: [],
  editorial: { sourceStatus: 'checking', rights: 'open', editorNote: null, sourceIds: [], isSample: false },
  fields: { title: 'Bir', lead: '', body: 'Mətn', updatedAt: String(rev), ...fields }, ...more,
});

// A server that behaves like the real one: numbers states, refuses old ones.
function server(start: ItemDoc) {
  let cur = start;
  const puts: SaveBody[] = [];
  const put = (b: SaveBody) => {
    puts.push(b);
    if (b.rev !== cur.rev) return Promise.reject(new ApiError(409, 'stale', 'x'));
    cur = { ...cur, rev: (cur.rev ?? 0) + 1, fields: { ...cur.fields, ...b.fields, updatedAt: String((cur.rev ?? 0) + 1) }, editorial: b.editorial ?? cur.editorial, relations: b.relations ?? cur.relations };
    return Promise.resolve(cur);
  };
  return {
    puts,
    put: vi.fn(put),
    now: () => cur,
    other: (fields: Record<string, unknown>) => { cur = { ...cur, rev: (cur.rev ?? 0) + 1, fields: { ...cur.fields, ...fields } }; },
  };
}

function open(s: ReturnType<typeof server>, auto = true) {
  const onTaken = vi.fn();
  const onLeft = vi.fn();
  const store = new DraftStore(s.now(), { put: s.put, load: () => Promise.resolve(s.now()), lastEditor: () => Promise.resolve('nigar.m@example.az') }, { auto: () => auto, onSaved: () => undefined, onTaken, onLeft });
  store.start();
  const type = (k: string, v: unknown) => { store.edit((d) => ({ ...d, fields: { ...d.fields, [k]: v } })); };
  return { store, type, onTaken, onLeft };
}

describe('draft', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('compares and merges by field', () => {
    expect(same({ a: [1, { b: null }] }, { a: [1, {}] })).toBe(true);
    expect(same([1], [1, 2])).toBe(false);
    expect(same([], {})).toBe(false);
    const base = draftOf(doc(1));
    const mine = draftOf(doc(1, { title: 'Mənim', lead: 'x' }));
    const theirs = draftOf(doc(2, { title: 'Onun', body: 'Yeni', lead: 'x' }));
    const m = merge(base, mine, theirs);
    expect(m.clashes).toEqual(['fields.title']); // the same new lead is no clash
    expect(m.taken.sort()).toEqual(['fields.body', 'fields.updatedAt']);
    expect(m.draft.fields).toMatchObject({ title: 'Mənim', body: 'Yeni', lead: 'x' });
    const rel = { id: '', type: 'about', from: { kind: 'news', id: 'news-a' }, to: { kind: 'poem', id: 'p' }, sourceId: null, status: 'checking', note: null };
    expect(changed({ ...base, relations: [rel] }, { ...base, relations: [{ ...rel, id: 'rel-1' }] })).toEqual([]);
  });

  it('saves after a pause, and at the latest after ten seconds of typing', async () => {
    const s = server(doc(1));
    const { store, type } = open(s);
    type('title', 'İ');
    await vi.advanceTimersByTimeAsync(IDLE_MS - 100);
    type('title', 'İk');
    await vi.advanceTimersByTimeAsync(IDLE_MS - 100);
    expect(s.puts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(s.puts).toHaveLength(1);
    expect(s.puts[0]).toMatchObject({ rev: 1, auto: true, fields: { title: 'İk' } });
    expect(store.get()).toMatchObject({ dirty: false, status: 'idle' });
    for (let ms = 0; ms < LONGEST_MS; ms += 500) {
      type('title', `İk${String(ms)}`);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(s.puts).toHaveLength(2);
  });

  it('keeps what is typed during a save and sends it next', async () => {
    const s = server(doc(1));
    const { store, type } = open(s);
    let answer: () => void = () => undefined;
    const real = s.put.getMockImplementation();
    s.put.mockImplementationOnce(async (b) => {
      await new Promise<void>((r) => { answer = r; });
      return real?.(b) ?? doc(0);
    });
    type('title', 'A');
    const first = store.save();
    type('title', 'AB');
    answer();
    expect(await first).toBe(false);
    expect(store.get()).toMatchObject({ dirty: true, draft: { fields: { title: 'AB' } } });
    await vi.advanceTimersByTimeAsync(LONGEST_MS);
    expect(s.now().fields.title).toBe('AB');
    expect(store.get().dirty).toBe(false);
  });

  it('takes a colleague’s change of another field and says so', async () => {
    const s = server(doc(1));
    const { store, type, onTaken } = open(s);
    s.other({ body: 'Nigarın mətni' });
    type('title', 'Mənim');
    expect(await store.save()).toBe(true);
    expect(s.now().fields).toMatchObject({ title: 'Mənim', body: 'Nigarın mətni' });
    expect(onTaken).toHaveBeenCalledWith('nigar.m@example.az', ['fields.body']);
    expect(store.get().epochs['fields.body']).toBe(1);
  });

  it('stops at the same field and never overwrites by itself', async () => {
    const s = server(doc(1));
    const { store, type } = open(s);
    s.other({ title: 'Nigarın', body: 'Onun mətni' });
    type('title', 'Mənim');
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(store.get().clash).toMatchObject({ email: 'nigar.m@example.az', parts: ['fields.title'] });
    type('lead', 'Giriş');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.puts).toHaveLength(1);
    expect(s.now().fields.title).toBe('Nigarın');
    expect(await store.settle('mine')).toBe(true);
    // Only my fields are written over hers.
    expect(s.now().fields).toMatchObject({ title: 'Mənim', lead: 'Giriş', body: 'Onun mətni' });
  });

  it('takes theirs and keeps my other changes', async () => {
    const s = server(doc(1));
    const { store, type } = open(s);
    s.other({ title: 'Nigarın' });
    type('title', 'Mənim');
    type('lead', 'Giriş');
    await store.save();
    await store.settle('theirs');
    expect(s.now().fields).toMatchObject({ title: 'Nigarın', lead: 'Giriş' });
    expect(store.get()).toMatchObject({ dirty: false, clash: null, draft: { fields: { title: 'Nigarın' } } });
  });

  it('tries again without a connection, and waits for a change after a refusal', async () => {
    const s = server(doc(1));
    const { store, type } = open(s);
    s.put.mockRejectedValueOnce(new TypeError('offline'));
    type('title', 'A');
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(store.get()).toMatchObject({ status: 'error', dirty: true });
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(store.get()).toMatchObject({ status: 'idle', dirty: false });
    s.put.mockRejectedValueOnce(new ApiError(422, 'invalid', 'slug: x'));
    type('title', 'B');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.put).toHaveBeenCalledTimes(3);
    type('title', 'C');
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(s.now().fields.title).toBe('C');
  });

  it('leaves a published item alone until asked, and hands the changes over on closing', async () => {
    const s = server(doc(1));
    const { store, type, onLeft } = open(s, false);
    type('title', 'A');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.puts).toHaveLength(0);
    await store.stop();
    const left = onLeft.mock.calls[0]?.[0] as Left;
    expect(left.draft.fields.title).toBe('A');
    s.other({ body: 'Başqa' });
    const again = new DraftStore(s.now(), { put: s.put, load: () => Promise.resolve(s.now()), lastEditor: () => Promise.resolve('') }, { auto: () => false, onSaved: () => undefined, onTaken: () => undefined, onLeft }, left);
    expect(again.get()).toMatchObject({ dirty: true, draft: { fields: { title: 'A', body: 'Başqa' } } });
    expect(await again.save()).toBe(true);
    expect(s.puts[0]).toMatchObject({ rev: 2, auto: false });
  });
});
