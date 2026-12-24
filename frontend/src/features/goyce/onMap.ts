import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';
import type { Place } from '../../api/types';
import { project } from './mapShape';

export const onMap = (p: Place) => (p.level !== 'mahal' && p.lat !== null && p.lon !== null ? project(p.lat, p.lon) : null);

/** Whether there is anything to show: places get their coordinates one by one. */
export const useHasMap = () => useQuery(queries.places()).data?.items.some(onMap) ?? false;
