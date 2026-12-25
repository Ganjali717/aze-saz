import { queryOptions } from '@tanstack/react-query';
import { apiGet, apiGetAll } from './client';
import type { Meta } from './meta';
import type {
  ArchiveDetail,
  AshiqCard,
  AshiqDetail,
  HavaCard,
  HavaDetail,
  Home,
  InstrumentDetail,
  Lesson,
  Lineage,
  ListPage,
  MediaDetail,
  NewsDetail,
  Page,
  Place,
  PlaceDetail,
  Poem,
  PublicationDetail,
  SearchResult,
  WikiImage,
} from './types';

function detail<T>(kind: string, path: string) {
  return queryOptions({ queryKey: [kind, path], queryFn: ({ signal }) => apiGet<T>(path, signal) });
}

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
  publication: (slug: string) => detail<PublicationDetail>('publication', `/publications/${encodeURIComponent(slug)}`),
  media: (slug: string) => detail<MediaDetail>('media', `/media/${encodeURIComponent(slug)}`),
  archive: (slug: string) => detail<ArchiveDetail>('archive', `/archive/${encodeURIComponent(slug)}`),
  lesson: (slug: string) => detail<Lesson>('lesson', `/lessons/${encodeURIComponent(slug)}`),
  news: (slug: string) => detail<NewsDetail>('news', `/news/${encodeURIComponent(slug)}`),
  place: (slug: string) => detail<PlaceDetail>('place', `/places/${encodeURIComponent(slug)}`),
  page: (slug: string) => ({ ...detail<Page | null>('page', `/pages/${encodeURIComponent(slug)}`), staleTime: Infinity }),
  places: () =>
    queryOptions({
      queryKey: ['places', 'all'],
      queryFn: async ({ signal }) => {
        const items = await apiGetAll<Place>('/places?limit=100', signal);
        return { items, total: items.length, facets: {}, nextCursor: null };
      },
      staleTime: Infinity,
    }),
  // Ashiq counts per place slug (facet of the ashiq list; a mahal or rayon
  // counts the ashiqs of its villages too).
  ashiqsPerPlace: () =>
    queryOptions({
      queryKey: ['ashiqs', 'perPlace'],
      queryFn: ({ signal }) => apiGet<ListPage<AshiqCard>>('/ashiqs?limit=1', signal),
      staleTime: Infinity,
      select: (d) => new Map((d.facets.place ?? []).map((f) => [f.value, f.count])),
    }),
  /** Every ashiq, for the filters of the map. */
  allAshiqs: () =>
    queryOptions({
      queryKey: ['ashiqs', 'all'],
      queryFn: ({ signal }) => apiGetAll<AshiqCard>('/ashiqs?limit=100', signal),
      staleTime: Infinity,
    }),
  images: () =>
    queryOptions({
      queryKey: ['images', 'all'],
      queryFn: ({ signal }) => apiGetAll<WikiImage>('/images?limit=100', signal),
      staleTime: Infinity,
    }),
  goyceHavas: () =>
    queryOptions({
      queryKey: ['havas', 'goyce'],
      queryFn: ({ signal }) => apiGetAll<HavaCard>('/havas?limit=100&region=G%C3%B6y%C3%A7%C9%99', signal),
      staleTime: Infinity,
    }),
  // GET /search: without `type` the API returns every category (5 hits
  // each); with `type` one category (20 hits).
  search: (q: string, type: string | undefined) =>
    queryOptions({
      queryKey: ['search', q, type ?? null],
      queryFn: ({ signal }) => {
        const params = new URLSearchParams({ q });
        if (type) params.set('type', type);
        return apiGet<SearchResult>(`/search?${params.toString()}`, signal);
      },
      enabled: q.trim().length >= 2,
      staleTime: 5 * 60_000,
    }),
  config: () => queryOptions({ queryKey: ['config'], queryFn: ({ signal }) => apiGet<{ turnstileSiteKey: string; passwordReset: boolean }>('/config', signal) }),
  lineage: () => queryOptions({ queryKey: ['lineage'], queryFn: ({ signal }) => apiGet<Lineage>('/lineage', signal) }),
  instrument: (slug: string) =>
    queryOptions({
      queryKey: ['instrument', slug],
      queryFn: ({ signal }) => apiGet<InstrumentDetail>(`/instruments/${encodeURIComponent(slug)}`, signal),
      staleTime: Infinity,
    }),
};
