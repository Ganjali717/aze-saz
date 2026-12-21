import { lazy } from 'react';

// Each page is its own chunk; the initial bundle holds only the layout.
export const HomePage = lazy(() => import('../pages/HomePage').then((m) => ({ default: m.HomePage })));
export const NotFoundPage = lazy(() => import('../pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
export const SectionStubPage = lazy(() =>
  import('../pages/SectionStubPage').then((m) => ({ default: m.SectionStubPage })),
);
