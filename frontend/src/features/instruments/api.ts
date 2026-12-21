import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';

export function useInstrument(slug: string) {
  return useQuery(queries.instrument(slug));
}
