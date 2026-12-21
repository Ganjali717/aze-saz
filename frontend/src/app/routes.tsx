import type { RouteObject } from 'react-router-dom';
import { Layout } from '../components/layout/Layout';
import { HomePage, NotFoundPage, SectionStubPage } from './lazyPages';

const stub = <SectionStubPage />;

// Section routes are stubs until their M2.x stage replaces them.
// Paths mirror app/paths.ts.
const sectionPaths = [
  'ashiqlar',
  'ashiqlar/ustad-sagird',
  'ashiq/:slug',
  'ashiq-aletleri',
  'ashiq-aletleri/:slug',
  'havalar',
  'hava/:slug',
  'notlar',
  'seirler',
  'seir/:slug',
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
      ...sectionPaths.map((path) => ({ path, element: stub })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
