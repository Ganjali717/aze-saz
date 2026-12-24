import { describe, expect, it } from 'vitest';
import type { Lineage } from '../../api/types';
import { ashiqCard } from '../../test/fixtures';
import { around, branches, centuries, isProven, kinOf, middleOf, whole, type Laid } from './lineage';

const src = { title: 'Mənbə', citation: null, url: null };
// "a>b" confirmed with a source, "a?b" being checked.
const graph = (links: string, periods: Record<string, string> = {}) => {
  const slugs = [...new Set(links.match(/[a-z]\d*/g) ?? [])];
  const data: Lineage = {
    nodes: slugs.map((s) => ashiqCard(s, `Aşıq ${s.toUpperCase()}`, { period: periods[s] ?? null })),
    edges: links.split(' ').map((l) => {
      const [from = '', to = ''] = l.split(/[>?]/);
      return { from, to, type: 'teacher_of', status: l.includes('>') ? 'confirmed' : 'checking', source: l.includes('>') ? src : null };
    }),
  };
  return kinOf(data);
};
const cols = (l: Laid) => l.cols.map((_, c) => l.nodes.filter((n) => n.col === c).map((n) => n.ashiq.slug).join(''));
const rows = (l: Laid) => Object.fromEntries(l.nodes.map((n) => [n.ashiq.slug, n.row]));

describe('the lineage', () => {
  it('shows a teacher before and two generations after the one in the middle', () => {
    const l = around(graph('z>a a>m m>p m>q p>x x>y'), 'm', 'Müasir');
    expect(cols(l)).toEqual(['a', 'm', 'pq', 'x']);
    expect(l.links.map((e) => e.from + e.to)).toEqual(['am', 'mp', 'mq', 'px']);
  });

  it('takes more teachers when there are no pupils of pupils', () => {
    expect(cols(around(graph('z>a a>m m>p'), 'm', ''))).toEqual(['z', 'a', 'm', 'p']);
  });

  it('puts pupils around their teacher and nobody over another', () => {
    const l = around(graph('m>a m>b m>c a>x a>y b>z'), 'm', '');
    expect(rows(l)).toMatchObject({ m: 1.5, a: 0.5, b: 1.5, c: 2.5, x: 0, y: 1 });
    for (const a of l.nodes) for (const b of l.nodes) if (a !== b && a.col === b.col) expect(Math.abs(a.row - b.row)).toBeGreaterThanOrEqual(1);
    expect(Math.min(...l.nodes.map((n) => n.row))).toBe(0);
  });

  it('keeps those who taught when a column is full, and counts the rest', () => {
    const l = around(graph('m>a m>b m>c m>d d>x'), 'm', '', { rows: 2 });
    expect(cols(l)).toEqual(['m', 'ad', 'x']);
    expect(l.more).toBe(2);
  });

  it('survives cycles, links to oneself, to nobody and twice', () => {
    const kin = graph('a>b b>a b>c c>c a>b');
    expect(kin.pupils.get('a')).toHaveLength(1);
    for (const l of [around(kin, 'a', ''), whole(kin, '')]) {
      expect(l.nodes.map((n) => n.ashiq.slug).sort()).toEqual(['a', 'b', 'c']);
      expect(l.links.every((e) => (l.nodes.find((n) => n.ashiq.slug === e.to)?.col ?? 0) > (l.nodes.find((n) => n.ashiq.slug === e.from)?.col ?? 0))).toBe(true);
    }
    expect(whole(graph('a>b b>a'), '').nodes).toHaveLength(2);
    const lost = kinOf({ nodes: [ashiqCard('a', 'A')], edges: [{ from: 'a', to: 'ghost', type: 'teacher_of', status: 'confirmed', source: null }] });
    expect(whole(lost, '').nodes).toEqual([]);
    expect(middleOf(lost)).toBeNull();
  });

  it('sets a generation by the longest way in the whole tree', () => {
    expect(cols(whole(graph('a>b b>c a>c c>d'), ''))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps a fixed row and moves the others out of its way', () => {
    const kin = graph('m>a m>b m>c');
    const l = whole(kin, '', { c: -3, b: 0 });
    const at = rows(l);
    expect((at.b ?? 0) - (at.c ?? 0)).toBe(3);
    expect((at.c ?? 0) + l.top).toBe(-3); // where it was put
    expect(new Set([at.a, at.b, at.c]).size).toBe(3);
  });

  it('keeps those who sang together out of the tree', () => {
    const kin = kinOf({ nodes: [ashiqCard('a', 'A'), ashiqCard('b', 'B')], edges: [{ from: 'a', to: 'b', type: 'peer_of', status: 'confirmed', source: src }] });
    expect(kin.peers.get('b')).toHaveLength(1);
    expect(kin.family.size + whole(kin, '').nodes.length).toBe(0);
  });

  it('calls a link proven only with a source', () => {
    const of = (l: string) => graph(l).pupils.get('a')?.[0];
    const [yes, no] = [of('a>b'), of('a?b')];
    expect([yes && isProven(yes), no && isProven(no), yes && isProven({ ...yes, source: null })]).toEqual([true, false, false]);
  });

  it('names the centuries of a generation', () => {
    const p = (...x: string[]) => x.map((period, i) => ashiqCard(`p${String(i)}`, 'P', { period }));
    expect(centuries(p('XIX əsr'), 'Müasir')).toBe('XIX');
    expect(centuries(p('XIX əsr', 'XIX–XX əsr'), 'Müasir')).toBe('XIX–XX');
    expect(centuries(p('XX əsr', 'Müasir'), 'Müasir')).toBe('XX–Müasir');
    expect(centuries([ashiqCard('q', 'Q', { period: null, birthYear: 1821, deathYear: 1926 })], '')).toBe('XIX–XX');
    expect(centuries([ashiqCard('q', 'Q', { period: null })], '')).toBe('');
  });

  it('chooses the middle: the wished one, or who taught the teachers', () => {
    const kin = graph('a>b b>c b>d d>e d>f');
    expect(middleOf(kin, 'nobody', 'c')).toBe('c');
    expect(middleOf(kin, 'nobody')).toBe('b');
  });

  it('lists everybody once on a narrow screen', () => {
    const kin = graph('a>c b>c c>d');
    const list = branches(whole(kin, ''));
    expect(list.map((b) => b.ashiq.slug)).toEqual(['a', 'b']);
    expect(list[0]?.pupils[0]?.pupils[0]?.ashiq.slug).toBe('d');
    expect(list[1]?.pupils).toEqual([]);
  });
});
