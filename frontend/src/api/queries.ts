import { queryOptions } from '@tanstack/react-query';
import { apiGet } from './client';
import type { Meta } from './meta';
import type { AshiqDetail, Home, Instrument, Lineage } from './types';

// Query definitions shared by the page hooks and the route prefetch
// (app/prefetch.ts), so both use the same keys and fetchers.
export const queries = {
  meta: () =>
    queryOptions({ queryKey: ['meta'], queryFn: ({ signal }) => apiGet<Meta>('/meta', signal), staleTime: Infinity }),
  home: () => queryOptions({ queryKey: ['home'], queryFn: ({ signal }) => apiGet<Home>('/home', signal) }),
  ashiq: (slug: string) =>
    queryOptions({
      queryKey: ['ashiq', slug],
      queryFn: ({ signal }) => apiGet<AshiqDetail>(`/ashiqs/${encodeURIComponent(slug)}`, signal),
    }),
  lineage: () => queryOptions({ queryKey: ['lineage'], queryFn: ({ signal }) => apiGet<Lineage>('/lineage', signal) }),
  instrument: (slug: string) =>
    queryOptions({
      queryKey: ['instrument', slug],
      queryFn: ({ signal }) => apiGet<Instrument>(`/instruments/${encodeURIComponent(slug)}`, signal),
      staleTime: Infinity,
    }),
};
