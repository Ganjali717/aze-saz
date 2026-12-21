import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';

export function useHome() {
  return useQuery(queries.home());
}
