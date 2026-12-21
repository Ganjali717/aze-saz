import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { apiGet } from '../../api/client';
import type { ListPage, Place } from '../../api/types';

export const PAGE_SIZE = 24;

function withParams(path: string, params: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

// A keyset-paginated catalog list. `params` are API filters (never the UI
// `view` parameter). Pages are appended with fetchNextPage ("Daha çox").
export function useCatalog<T>(path: string, params: Record<string, string | undefined>) {
  const query = useInfiniteQuery({
    queryKey: [path, params],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      apiGet<ListPage<T>>(withParams(path, { ...params, limit: String(PAGE_SIZE), cursor: pageParam }), signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const first = query.data?.pages[0];
  return {
    ...query,
    items: query.data?.pages.flatMap((p) => p.items) ?? [],
    total: first?.total ?? 0,
    facets: first?.facets ?? {},
  };
}

// A sub-list of one record (profile tabs). These endpoints return the whole
// list and take no paging parameters.
export function useSubList<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => apiGet<ListPage<T>>(path, signal),
    enabled,
  });
}

// All places, for facet labels and the Göyçə section. Small reference list.
export function usePlaces() {
  return useQuery({
    queryKey: ['places', 'all'],
    queryFn: ({ signal }) => apiGet<ListPage<Place>>('/places?limit=100', signal),
    staleTime: Infinity,
  });
}
