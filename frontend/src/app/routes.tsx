import type { RouteObject } from 'react-router-dom';
import { Layout } from '../components/layout/Layout';
import {
  AboutPage,
  ArchiveItemPage,
  ArchivePage,
  AshiqPage,
  AshiqsPage,
  GoycePage,
  HavaPage,
  HavasPage,
  HomePage,
  InstrumentPage,
  InstrumentsPage,
  LessonPage,
  LessonsPage,
  LibraryPage,
  LineagePage,
  MediaListPage,
  MediaPage,
  NewsItemPage,
  NewsListPage,
  NotFoundPage,
  NotationsPage,
  PlacePage,
  PoemPage,
  PoemsPage,
  PublicationPage,
  SearchPage,
  SectionStubPage,
} from './lazyPages';

const stub = <SectionStubPage />;

// Section routes are stubs until their M2.x stage replaces them.
// Paths mirror app/paths.ts.
const sectionPaths = [
  'cms',
  'cms/login',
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
      { path: 'kitabxana', element: <LibraryPage /> },
      { path: 'kitabxana/:slug', element: <PublicationPage /> },
      { path: 'media', element: <MediaListPage /> },
      { path: 'media/:slug', element: <MediaPage /> },
      { path: 'arxiv', element: <ArchivePage /> },
      { path: 'arxiv/:slug', element: <ArchiveItemPage /> },
      { path: 'goyce', element: <GoycePage /> },
      { path: 'goyce/:section', element: <GoycePage /> },
      { path: 'yer/:slug', element: <PlacePage /> },
      { path: 'tedris', element: <LessonsPage /> },
      { path: 'tedris/:slug', element: <LessonPage /> },
      { path: 'xeberler', element: <NewsListPage /> },
      { path: 'xeberler/:slug', element: <NewsItemPage /> },
      { path: 'haqqinda/:page', element: <AboutPage /> },
      { path: 'axtaris', element: <SearchPage /> },
      ...sectionPaths.map((path) => ({ path, element: stub })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
