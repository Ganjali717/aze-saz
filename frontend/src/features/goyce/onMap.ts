import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';
import type { Place } from '../../api/types';
import { azFold } from '../../lib/azNormalize';
import { project } from './mapShape';

export const onMap = (p: Place) => (p.level !== 'mahal' && p.lat !== null && p.lon !== null ? project(p.lat, p.lon) : null);

/** Whether there is anything to show: places get their coordinates one by one. */
export const useHasMap = () => useQuery(queries.places()).data?.items.some(onMap) ?? false;

/** A village is found by any of its names, whatever letters are typed. */
export function matches(p: Place, text: string): boolean {
  const q = azFold(text.trim());
  return q === '' || [p.name, p.historicalName, p.modernName, ...p.altNames].some((n) => n && azFold(n).includes(q));
}
