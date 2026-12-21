import type { RouteObject } from 'react-router-dom';
import { Layout } from '../components/layout/Layout';
import {
  AshiqPage,
  AshiqsPage,
  HavaPage,
  HavasPage,
  HomePage,
  InstrumentPage,
  InstrumentsPage,
  LineagePage,
  NotationsPage,
  NotFoundPage,
  PoemPage,
  PoemsPage,
  SectionStubPage,
} from './lazyPages';

const stub = <SectionStubPage />;

// Section routes are stubs until their M2.x stage replaces them.
// Paths mirror app/paths.ts.
const sectionPaths = [
  'kitabxana',
  'kitabxana/:slug',
  'media',
  'media/:slug',
  'arxiv',
  'arxiv/:slug',
  'goyce',
  'goyce/:section',
  'yer/:slug',
  'tedris',
  'tedris/:slug',
  'xeberler',
  'xeberler/:slug',
  'haqqinda/:page',
  'axtaris',
  'redaksiya',
];

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'ashiqlar', element: <AshiqsPage /> },
      { path: 'ashiqlar/ustad-sagird', element: <LineagePage /> },
      { path: 'ashiq/:slug', element: <AshiqPage /> },
      { path: 'ashiq-aletleri', element: <InstrumentsPage /> },
      { path: 'ashiq-aletleri/:slug', element: <InstrumentPage /> },
      { path: 'havalar', element: <HavasPage /> },
      { path: 'hava/:slug', element: <HavaPage /> },
      { path: 'notlar', element: <NotationsPage /> },
      { path: 'seirler', element: <PoemsPage /> },
      { path: 'seir/:slug', element: <PoemPage /> },
      ...sectionPaths.map((path) => ({ path, element: stub })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
