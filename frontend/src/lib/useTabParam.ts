import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

// The selected tab of a detail page lives in `?tab=`; the first tab is the
// default and keeps the URL clean.
export function useTabParam<T extends string>(ids: readonly T[]): [T, (id: string) => void] {
  const [search, setSearch] = useSearchParams();
  const first = ids[0] as T;
  const raw = search.get('tab');
  const tab = ids.includes(raw as T) ? (raw as T) : first;
  const select = useCallback(
    (id: string) => {
      setSearch(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id === first) next.delete('tab');
          else next.set('tab', id);
          return next;
        },
        { replace: true },
      );
    },
    [first, setSearch],
  );
  return [tab, select];
}
