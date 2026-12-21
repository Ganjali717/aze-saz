import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';

export function useAshiq(slug: string) {
  return useQuery(queries.ashiq(slug));
}

export function useLineage() {
  return useQuery(queries.lineage());
}
