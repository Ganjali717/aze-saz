import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../../api/client';
import { useSite } from '../../api/site';
import type { PageView } from './types';

// The server names the built pages in the head: the choice between the
// built-in page and the blocks is made before the first paint. After a
// publication /site has the newer list.
const atStart = () => document.head.querySelector<HTMLMetaElement>('meta[name="built-pages"]')?.content.split(' ') ?? [];

export function useIsBuilt(name: string): boolean {
  const site = useSite();
  return site?.pages ? name in site.pages : atStart().includes(name);
}

export const blocksQuery = (name: string) => ({
  queryKey: ['site-page', name],
  queryFn: ({ signal }: { signal?: AbortSignal }) => apiGet<PageView>(`/site/page?key=${encodeURIComponent(name)}`, signal),
  staleTime: 60_000,
});

export const usePageBlocks = (name: string, enabled: boolean) => useQuery({ ...blocksQuery(name), enabled });
