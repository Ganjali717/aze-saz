import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { isNotFound } from '../../lib/apiErrors';
import { ErrorBlock } from './ErrorBlock';
import { NotFoundBlock } from './NotFoundBlock';

// Loading skeleton, 404 page or error with retry for a detail page; renders
// `children(data)` once loaded.
export function DetailState<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.isPending) return <div className="page profile-skeleton skeleton" aria-busy="true" />;
  if (query.isError) return isNotFound(query.error) ? <NotFoundBlock /> : <ErrorBlock onRetry={() => void query.refetch()} />;
  return <div className="page">{children(query.data)}</div>;
}
