import { useQuery } from '@tanstack/react-query';
import { apiGet } from './client';

export interface Health {
  status: 'ok';
  version: string;
  commit: string;
}

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => apiGet<Health>('/health', signal),
  });
}
