import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';
import type { AshiqCard, Place } from '../../api/types';
import { azFold } from '../../lib/azNormalize';
import { inFrame } from './frame';

export type Placed = Place & { lat: number; lon: number };

/** On the map: a village (or another place) with its position known. */
export const isPlaced = (p: Place): p is Placed => p.level === 'kend' && p.lat !== null && p.lon !== null && inFrame(p.lat, p.lon);

/** Whether there is anything to show: places get their coordinates one by one. */
export const useHasMap = () => useQuery(queries.places()).data?.items.some(isPlaced) ?? false;

/** The historical Azerbaijani name first, the one of today after it. */
export function names(p: Place): { main: string; today: string | null } {
  const main = p.historicalName ?? p.name;
  return { main, today: p.modernName && p.modernName !== main ? p.modernName : null };
}

/** A village is found by any of its names, whatever letters are typed. */
export function matches(p: Place, text: string): boolean {
  const q = azFold(text.trim());
  return q === '' || [p.name, p.historicalName, p.modernName, ...p.altNames].some((n) => n && azFold(n).includes(q));
}

/** How many of these ashiqs each place has: the village and all it is part of. */
export function countPerPlace(ashiqs: AshiqCard[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of ashiqs) for (const slug of new Set(a.places.map((p) => p.slug))) out.set(slug, (out.get(slug) ?? 0) + 1);
  return out;
}
