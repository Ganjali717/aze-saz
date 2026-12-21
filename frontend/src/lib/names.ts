import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { queries } from '../api/queries';

// Display names for slugs used as facet values (ashiq and hava slugs).
// Falls back to the slug while loading.
export function useNames() {
  const ashiqs = useQuery(queries.ashiqNames());
  const havas = useQuery(queries.havaNames());
  const ashiq = useCallback((slug: string) => ashiqs.data?.get(slug) ?? slug, [ashiqs.data]);
  const hava = useCallback((slug: string) => havas.data?.get(slug) ?? slug, [havas.data]);
  return { ashiq, hava };
}
