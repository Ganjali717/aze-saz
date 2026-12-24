import { describe, expect, it } from 'vitest';
import { ago, num, personName } from './hello';
import { filterQuery, isFiltered, LIST_KEYS, type ListFilter } from './listParams';

describe('small texts of the list', () => {
  it('says how long ago', () => {
    const now = new Date(2026, 11, 23, 14, 30);
    const at = (...a: [number, number, number, number?, number?]) => ago(new Date(...a).toISOString(), now).text;
    expect(at(2026, 11, 23, 14, 30)).toBe('indi');
    expect(at(2026, 11, 23, 14, 18)).toBe('12 dəq');
    expect(at(2026, 11, 23, 13, 20)).toBe('1 saat');
    expect(at(2026, 11, 22, 23, 50)).toBe('dünən');
    expect(at(2026, 11, 20)).toBe('20 dek');
    expect(at(2025, 11, 20)).toBe('20 dek 2025');
    expect(ago('x', now).text).toBe('—');
  });
  it('writes numbers and people', () => {
    expect([num(5), num(1278), num(1234567)]).toEqual(['5', '1\u00a0278', '1\u00a0234\u00a0567']);
    expect([personName('nigar.memmedova@x.az'), personName('ramil@x.az')]).toEqual(['Nigar M.', 'Ramil']);
  });
  it('keeps the filter in the address, in one order', () => {
    const of = (more: Partial<ListFilter>): ListFilter => ({ ...(Object.fromEntries(LIST_KEYS.map((k) => [k, ''])) as ListFilter), ...more });
    const f = of({ q: 'saz', kind: 'hava', workflow: 'draft' });
    expect(filterQuery(f)).toBe('kind=hava&workflow=draft&q=saz');
    expect(isFiltered(f)).toBe(true);
    expect(isFiltered(of({ kind: 'hava', sort: 'title' }))).toBe(false);
  });
});
