import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../../api/client';
import type { Home } from '../../api/types';

export function useHome() {
  return useQuery({
    queryKey: ['home'],
    queryFn: ({ signal }) => apiGet<Home>('/home', signal),
  });
}
