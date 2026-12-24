import type { AshiqCard, Lineage } from '../../api/types';

export type Edge = Lineage['edges'][number];

/** Confirmed, and the reader can see by what. Everything else is dashed. */
export const isProven = (e: Edge) => e.status === 'confirmed' && e.source !== null;

export interface Kin {
  bySlug: Map<string, AshiqCard>;
  teachers: Map<string, Edge[]>;
  pupils: Map<string, Edge[]>;
  family: Map<string, Edge[]>;
  peers: Map<string, Edge[]>;
}

/** The links by person. A link to nobody, to oneself or twice is dropped. */
export function kinOf(data: Lineage): Kin {
  const bySlug = new Map(data.nodes.map((n) => [n.slug, n]));
  const kin: Kin = { bySlug, teachers: new Map(), pupils: new Map(), family: new Map(), peers: new Map() };
  const add = (m: Map<string, Edge[]>, key: string, e: Edge) => { m.set(key, [...(m.get(key) ?? []), e]); };
  const seen = new Set<string>();
  for (const e of data.edges) {
    const id = `${e.type} ${e.from} ${e.to}`;
    if (e.from === e.to || !bySlug.has(e.from) || !bySlug.has(e.to) || seen.has(id)) continue;
    seen.add(id);
    if (e.type === 'teacher_of') {
      add(kin.pupils, e.from, e);
      add(kin.teachers, e.to, e);
    } else {
      const m = e.type === 'peer_of' ? kin.peers : kin.family;
      add(m, e.from, e);
      add(m, e.to, e);
    }
  }
  return kin;
}

export interface Placed {
  ashiq: AshiqCard;
  /** The generation, from the left. */
  col: number;
  /** The place in the column; a half stands between two. */
  row: number;
}
export interface Laid {
  nodes: Placed[];
  links: Edge[];
  cols: string[]; // the centuries of each generation
  rows: number;
  /** Pupils of the people shown who did not fit. */
  more: number;
  /** What a fixed row is less by here: the first row is drawn at 0. */
  top: number;
}

const roman = (s: string) => {
  const v: Record<string, number> = { I: 1, V: 5, X: 10 };
  return s.split('').reduce((sum, c, i) => sum + (v[c] ?? 0) * ((v[s[i + 1] ?? ''] ?? 0) > (v[c] ?? 0) ? -1 : 1), 0);
};
const toRoman = (n: number) => 'X'.repeat(Math.floor(n / 10)) + (['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n % 10] ?? '');
const MODERN = 99;

/** From the first to the last century of these people, «XIX–XX». */
export function centuries(people: AshiqCard[], modern: string): string {
  const all = people.flatMap((p) => {
    const named = (p.period?.match(/\b[IVX]+\b/g) ?? []).map(roman);
    if (named.length > 0) return named;
    if (/müasir/i.test(p.period ?? '')) return [MODERN];
    return [p.birthYear, p.deathYear].flatMap((y) => (y ? [Math.floor((y - 1) / 100) + 1] : []));
  });
  if (all.length === 0) return '';
  const [lo, hi] = [Math.min(...all), Math.max(...all)];
  const word = (n: number) => (n === MODERN ? modern : toRoman(n));
  return lo === hi ? word(lo) : `${word(lo)}–${word(hi)}`;
}

/** People in columns, each beside the middle of their teachers and never
 * over another; the links between neighbouring or further columns. */
function place(kin: Kin, gens: string[][], modern: string, more: number, pins: Record<string, number> = {}): Laid {
  const at = new Map<string, Placed>();
  gens.forEach((slugs, col) => {
    const wish = slugs.map((slug, i) => {
      const rows = (kin.teachers.get(slug) ?? []).flatMap((e) => at.get(e.from)?.row ?? []);
      const pin = pins[slug];
      if (pin !== undefined) return { slug, i, row: pin, pinned: true };
      return { slug, i, pinned: false, row: rows.length > 0 ? rows.reduce((a, b) => a + b, 0) / rows.length : i };
    }).sort((a, b) => a.row - b.row || a.i - b.i);
    // Those of one teacher spread around that teacher's row.
    const placed: { slug: string; row: number }[] = [];
    for (let i = 0; i < wish.length;) {
      let j = i;
      while (j < wish.length && wish[j]?.row === wish[i]?.row && (j === i || !wish[j]?.pinned && !wish[i]?.pinned)) j++;
      const mid = wish[i]?.row ?? 0;
      for (let k = i; k < j; k++) placed.push({ slug: wish[k]?.slug ?? '', row: mid + k - i - (j - i - 1) / 2 });
      i = j;
    }
    // The fixed ones keep their rows, the others go below what is taken.
    const fixed: number[] = [];
    for (const p of placed.filter((x) => pins[x.slug] !== undefined)) {
      if (fixed.some((r) => Math.abs(r - p.row) < 1)) p.row = Math.max(...fixed) + 1;
      fixed.push(p.row);
    }
    fixed.sort((x, y) => x - y);
    let last = -Infinity;
    for (const p of placed.filter((x) => pins[x.slug] === undefined)) {
      p.row = Math.max(p.row, last + 1);
      for (const r of fixed) if (Math.abs(r - p.row) < 1) p.row = r + 1;
      last = p.row;
    }
    for (const p of placed) {
      const ashiq = kin.bySlug.get(p.slug);
      if (ashiq) at.set(p.slug, { ashiq, col, row: p.row });
    }
  });
  const nodes = [...at.values()];
  const top = nodes.length > 0 ? Math.min(...nodes.map((n) => n.row)) : 0;
  for (const n of nodes) n.row -= top;
  const links = nodes.flatMap((n) => (kin.pupils.get(n.ashiq.slug) ?? []).filter((e) => (at.get(e.to)?.col ?? -1) > n.col));
  return { nodes, links, cols: gens.map((g) => centuries(g.flatMap((s) => kin.bySlug.get(s) ?? []), modern)), rows: nodes.length > 0 ? Math.max(...nodes.map((n) => n.row)) + 1 : 0, more, top };
}

const count = (m: Map<string, Edge[]>, slug: string) => m.get(slug)?.length ?? 0;

/** Who stands in the middle: the wished one if they have links, otherwise the
 * person with the most pupils who also have pupils. */
export function middleOf(kin: Kin, ...wished: (string | undefined)[]): string | null {
  for (const s of wished) if (s && (count(kin.teachers, s) > 0 || count(kin.pupils, s) > 0)) return s;
  const weight = (s: string) => (kin.pupils.get(s) ?? []).reduce((n, e) => n + 1 + 2 * count(kin.pupils, e.to), 0);
  return [...kin.pupils.keys()].reduce<string | null>((best, s) => (best === null || weight(s) > weight(best) ? s : best), null);
}

/** Up to four generations around one ashiq: a teacher's before, two after, or
 * more on the other side when one side is short. A cycle is cut: everybody
 * stands once. */
export function around(kin: Kin, slug: string, modern: string, { cols = 4, rows = 5 } = {}): Laid {
  const seen = new Set([slug]);
  const grow = (from: string[], next: Map<string, Edge[]>, side: 'from' | 'to') => {
    const out: string[][] = [];
    for (let last = from; out.length < cols - 1;) {
      const step = last.flatMap((s) => (next.get(s) ?? []).map((e) => e[side])).filter((s) => !seen.has(s) && seen.add(s));
      if (step.length === 0) break;
      out.push(step);
      last = step;
    }
    return out;
  };
  const down = grow([slug], kin.pupils, 'to');
  const up = grow([slug], kin.teachers, 'from');
  const after = Math.min(down.length, cols - 1 - Math.min(up.length, 1));
  const before = Math.min(up.length, cols - 1 - after);
  let more = 0;
  let shown: string[] = [slug];
  const cut = (gen: string[], next: Map<string, Edge[]>) => {
    // Only the kin of those who are shown; the ones with pupils first.
    const kept = gen.filter((s) => (next.get(s) ?? []).some((e) => shown.includes(e.from) || shown.includes(e.to)));
    const order = [...kept].sort((a, b) => count(kin.pupils, b) - count(kin.pupils, a)).slice(0, rows);
    if (next === kin.teachers) more += kept.length - order.length;
    shown = kept.filter((s) => order.includes(s));
    return shown;
  };
  const right = down.slice(0, after).map((g) => cut(g, kin.teachers));
  shown = [slug];
  const left = up.slice(0, before).map((g) => cut(g, kin.pupils)).reverse();
  return place(kin, [...left, [slug], ...right].filter((g) => g.length > 0), modern, more);
}

/** Everybody with a teacher or a pupil; a generation is the longest way from
 * somebody without a teacher. */
export function whole(kin: Kin, modern: string, pins?: Record<string, number>): Laid {
  const people = [...kin.bySlug.keys()].filter((s) => count(kin.teachers, s) > 0 || count(kin.pupils, s) > 0);
  const depth = new Map<string, number>();
  const of = (slug: string, way: Set<string>): number => {
    const known = depth.get(slug);
    if (known !== undefined) return known;
    const before = (kin.teachers.get(slug) ?? []).filter((e) => !way.has(e.from)).map((e) => of(e.from, new Set(way).add(e.from)) + 1);
    const d = Math.max(0, ...before);
    if (way.size === 1) depth.set(slug, d); // whole only from its own start
    return d;
  };
  const gens: string[][] = [];
  for (const s of people) {
    const d = of(s, new Set([s]));
    (gens[d] ??= []).push(s);
  }
  return place(kin, gens.filter((g) => g.length > 0), modern, 0, pins);
}

/** How large the field is drawn; the fourth is its own size. */
export const STEPS = [0.5, 0.65, 0.8, 1, 1.25, 1.5];

export interface Branch {
  ashiq: AshiqCard;
  link: Edge | null; // from the teacher above
  pupils: Branch[];
}

/** The same people as a list with steps, for a narrow screen: everybody once,
 * under the first of their teachers. */
export function branches(laid: Laid): Branch[] {
  const col = new Map(laid.nodes.map((n) => [n.ashiq.slug, n.col]));
  const seen = new Set<string>();
  const grow = (n: Placed, link: Edge | null): Branch => {
    seen.add(n.ashiq.slug);
    const pupils: Branch[] = [];
    for (const e of laid.links.filter((l) => l.from === n.ashiq.slug)) {
      const to = laid.nodes.find((x) => x.ashiq.slug === e.to);
      if (to && !seen.has(e.to)) pupils.push(grow(to, e));
    }
    return { ashiq: n.ashiq, link, pupils };
  };
  const starts = laid.nodes.filter((n) => !laid.links.some((l) => l.to === n.ashiq.slug)).sort((a, b) => (col.get(a.ashiq.slug) ?? 0) - (col.get(b.ashiq.slug) ?? 0) || a.row - b.row);
  return starts.filter((n) => !seen.has(n.ashiq.slug)).map((n) => grow(n, null));
}
