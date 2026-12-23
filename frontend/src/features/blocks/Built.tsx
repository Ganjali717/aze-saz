import { lazy, Suspense, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useIsBuilt, usePageBlocks } from './api';

const Blocks = lazy(() => import('./Blocks').then((m) => ({ default: m.Blocks })));

/** A page of the site: the owner's blocks when there are any, with the
 * built-in page as the block «main»; otherwise the built-in page. */
export function Built({ name: base, param, children }: { name: string; /** The part of the address that tells the pages of a section apart. */ param?: string; children: ReactNode }) {
  const at = useParams();
  const name = param && at[param] ? `${base}-${at[param]}` : base;
  const built = useIsBuilt(name);
  const q = usePageBlocks(name, built);
  // Blocks that cannot be loaded must not take the page away.
  if (!built || q.isError) return children;
  if (!q.data) return <div className="page profile-skeleton skeleton" aria-busy="true" />;
  return (
    <Suspense fallback={<div className="page profile-skeleton skeleton" aria-busy="true" />}>
      <Blocks page={q.data} home={name === 'home'} main={children} />
    </Suspense>
  );
}
