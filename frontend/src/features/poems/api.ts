import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';

export function usePoem(slug: string) {
  return useQuery(queries.poem(slug));
}
