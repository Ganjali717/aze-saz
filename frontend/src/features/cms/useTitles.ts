import { useQueries } from '@tanstack/react-query';
import { cms } from './api';

const CHUNK = 100;

/** Names of items by «kind:id»: the editor never shows an id where there is
 * a name. A deleted item has none. */
export function useTitles(refs: string[]): (kind: string, id: string) => string | undefined {
  const all = [...new Set(refs)].sort();
  const chunks = Array.from({ length: Math.ceil(all.length / CHUNK) }, (_, i) => all.slice(i * CHUNK, (i + 1) * CHUNK));
  return useQueries({
    queries: chunks.map((refs) => ({
      queryKey: ['cms', 'titles', refs],
      queryFn: () => cms<{ items: { kind: string; id: string; title: string }[] }>('GET', `/cms/titles?${refs.map((r) => `ref=${encodeURIComponent(r)}`).join('&')}`),
      staleTime: 60_000,
    })),
    combine: (rs) => {
      const names = new Map(rs.flatMap((r) => r.data?.items ?? []).map((x) => [`${x.kind}:${x.id}`, x.title]));
      return (kind: string, id: string) => names.get(`${kind}:${id}`);
    },
  });
}
