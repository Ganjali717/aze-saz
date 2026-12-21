import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

// List filters live in the URL, so a filtered list can be shared and the
// back button works. Changing a filter replaces the history entry.
export function useListParams<K extends string>(keys: readonly K[]) {
  const [search, setSearch] = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, search.get(k) ?? undefined])) as Record<K, string | undefined>;

  const set = useCallback(
    (key: K, value: string | undefined) => {
      setSearch(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value) next.set(key, value);
          else next.delete(key);
          return next;
        },
        { replace: true },
      );
    },
    [setSearch],
  );

  const reset = useCallback(() => {
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const k of keys) if (k !== 'view') next.delete(k);
        return next;
      },
      { replace: true },
    );
  }, [keys, setSearch]);

  const active = keys.some((k) => k !== 'view' && values[k]);
  return { values, set, reset, active };
}
