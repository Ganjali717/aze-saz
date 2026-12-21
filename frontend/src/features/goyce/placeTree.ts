import type { Place } from '../../api/types';

export interface PlaceNode {
  place: Place;
  children: PlaceNode[];
}

// mahal → rayon → kənd from parentId (TZ v2 §3.B.2). Siblings keep the API
// order (Azerbaijani alphabet). Orphans (unknown parent) become roots.
export function buildPlaceTree(places: Place[]): PlaceNode[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  const kids = new Map<string, Place[]>();
  const roots: Place[] = [];
  for (const p of places) {
    if (p.parentId && byId.has(p.parentId)) kids.set(p.parentId, [...(kids.get(p.parentId) ?? []), p]);
    else roots.push(p);
  }
  const grow = (p: Place, seen: Set<string>): PlaceNode => ({
    place: p,
    children: seen.has(p.id) ? [] : (kids.get(p.id) ?? []).map((c) => grow(c, new Set(seen).add(p.id))),
  });
  return roots.map((r) => grow(r, new Set()));
}
