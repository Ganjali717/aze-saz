import type { Editorial, ItemDoc, Relation, Seo } from './api';

// What the editor changes in one item, and how two people's changes meet.
// A part is one field («fields.title», «editorial.rights», «seo.title») or
// the whole list of relations (outgoing ones, or `incoming`).
export interface Draft {
  fields: Record<string, unknown>;
  editorial: Editorial;
  seo: Seo;
  relations: Relation[];
  /** Relations of other items that end here. */
  incoming: Relation[];
}

export type Part = string;

const NO_SEO: Seo = { title: null, description: null, ogImage: null, noindex: false };

export function draftOf(doc: ItemDoc): Draft {
  return {
    fields: doc.fields,
    editorial: { ...doc.editorial, unknown: doc.editorial.unknown ?? [] },
    seo: doc.seo ?? NO_SEO,
    relations: doc.relations.filter((r) => r.from.kind === doc.kind && r.from.id === doc.id),
    incoming: doc.relations.filter((r) => !(r.from.kind === doc.kind && r.from.id === doc.id)),
  };
}

/** Deep equality of JSON values; an absent field equals null. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b || (a ?? null) === (b ?? null)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return false;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]));
}

// The server gives a new relation its id and its direction: they are not a
// change of the editor.
const bare = (rels: Relation[]) => rels.map((r) => [r.type, r.from.kind, r.from.id, r.to.kind, r.to.id, r.sourceId, r.status, r.note]);

function partsOf(d: Draft): Record<Part, unknown> {
  const out: Record<Part, unknown> = { relations: d.relations, incoming: d.incoming };
  for (const group of ['fields', 'editorial', 'seo'] as const) {
    for (const [k, v] of Object.entries(d[group])) out[`${group}.${k}`] = v;
  }
  return out;
}

const samePart = (p: Part, a: unknown, b: unknown) =>
  p === 'relations' || p === 'incoming' ? same(bare((a ?? []) as Relation[]), bare((b ?? []) as Relation[])) : same(a, b);

/** The parts that differ. */
export function changed(a: Draft, b: Draft): Part[] {
  const x = partsOf(a);
  const y = partsOf(b);
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((p) => !samePart(p, x[p], y[p]));
}

export const valueOf = (d: Draft, p: Part): unknown => partsOf(d)[p];

export interface Merge {
  /** Theirs with my changes on top. */
  draft: Draft;
  /** Changed by both, differently. */
  clashes: Part[];
  /** Taken from them into my draft. */
  taken: Part[];
}

/** Puts my changes since `base` on top of `theirs`. */
export function merge(base: Draft, mine: Draft, theirs: Draft): Merge {
  const my = new Set(changed(base, mine));
  const other = changed(base, theirs);
  const differ = new Set(changed(mine, theirs));
  return {
    draft: pick(theirs, mine, [...my]),
    clashes: other.filter((p) => my.has(p) && differ.has(p)),
    taken: other.filter((p) => !my.has(p)),
  };
}

/** `into` with the given parts of `from`. */
export function pick(into: Draft, from: Draft, parts: Part[]): Draft {
  const out: Draft = { fields: { ...into.fields }, editorial: { ...into.editorial }, seo: { ...into.seo }, relations: into.relations, incoming: into.incoming };
  for (const p of parts) {
    if (p === 'relations' || p === 'incoming') {
      out[p] = from[p];
      continue;
    }
    const [group = '', key = ''] = p.split('.');
    (out[group as 'fields'])[key] = (from[group as 'fields'])[key];
  }
  return out;
}
