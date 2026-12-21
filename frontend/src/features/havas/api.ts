import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';

export function useHava(slug: string) {
  return useQuery(queries.hava(slug));
}
