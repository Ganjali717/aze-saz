import { queryOptions } from '@tanstack/react-query';
import { apiGet } from './client';
import type { Meta } from './meta';
import type { AshiqCard, AshiqDetail, HavaCard, HavaDetail, Home, Instrument, Lineage, ListPage, Poem } from './types';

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
  hava: (slug: string) =>
    queryOptions({
      queryKey: ['hava', slug],
      queryFn: ({ signal }) => apiGet<HavaDetail>(`/havas/${encodeURIComponent(slug)}`, signal),
    }),
  poem: (slug: string) =>
    queryOptions({
      queryKey: ['poem', slug],
      queryFn: ({ signal }) => apiGet<Poem>(`/poems/${encodeURIComponent(slug)}`, signal),
    }),
  // Name lookups for facet labels (author, performer, hava slugs). The
  // catalogs are small; one page of 100 covers them.
  ashiqNames: () =>
    queryOptions({
      queryKey: ['names', 'ashiqs'],
      queryFn: ({ signal }) => apiGet<ListPage<AshiqCard>>('/ashiqs?limit=100', signal),
      staleTime: Infinity,
      select: (d) => new Map(d.items.map((a) => [a.slug, a.displayName])),
    }),
  havaNames: () =>
    queryOptions({
      queryKey: ['names', 'havas'],
      queryFn: ({ signal }) => apiGet<ListPage<HavaCard>>('/havas?limit=100', signal),
      staleTime: Infinity,
      select: (d) => new Map(d.items.map((h) => [h.slug, h.name])),
    }),
  lineage: () => queryOptions({ queryKey: ['lineage'], queryFn: ({ signal }) => apiGet<Lineage>('/lineage', signal) }),
  instrument: (slug: string) =>
    queryOptions({
      queryKey: ['instrument', slug],
      queryFn: ({ signal }) => apiGet<Instrument>(`/instruments/${encodeURIComponent(slug)}`, signal),
      staleTime: Infinity,
    }),
};
