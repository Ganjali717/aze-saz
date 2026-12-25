import type { RouteObject } from 'react-router-dom';
import { Suspense } from 'react';
import { ErrorBoundary } from '../components/layout/ErrorBoundary';
import { Layout } from '../components/layout/Layout';
import { Built } from '../features/blocks/Built';
import {
  AboutPage,
  BuilderPage,
  ArchiveItemPage,
  ArchivePage,
  AshiqPage,
  AshiqsPage,
  DressPage,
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
  ReaderPage,
  SearchPage,
  VisionPage,
  CmsPage,
} from './lazyPages';

// /cms/* has its own frame (CmsApp): no public header, topbar, mega menu or
// footer (EM, CMS shell).
export const routes: RouteObject[] = [
  {
    path: 'cms/*',
    element: (
      <ErrorBoundary>
        <Suspense fallback={null}>
          <CmsPage />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    element: <Layout />,
    children: [
      { index: true, element: <Built name="home"><HomePage /></Built> },
      { path: 'gorme-rejimi', element: <VisionPage /> },
      { path: 'ashiqlar', element: <Built name="ashiqs"><AshiqsPage /></Built> },
      { path: 'ashiqlar/ustad-sagird', element: <Built name="lineage"><LineagePage /></Built> },
      { path: 'ashiq/:slug', element: <AshiqPage /> },
      { path: 'ashiq-aletleri', element: <Built name="instruments"><InstrumentsPage /></Built> },
      { path: 'ashiq-geyimi', element: <Built name="dress"><DressPage /></Built> },
      { path: 'ashiq-aletleri/:slug', element: <InstrumentPage /> },
      { path: 'havalar', element: <Built name="havas"><HavasPage /></Built> },
      { path: 'hava/:slug', element: <HavaPage /> },
      { path: 'notlar', element: <Built name="notations"><NotationsPage /></Built> },
      { path: 'seirler', element: <Built name="poems"><PoemsPage /></Built> },
      { path: 'seir/:slug', element: <PoemPage /> },
      { path: 'kitabxana', element: <Built name="library"><LibraryPage /></Built> },
      { path: 'kitabxana/:slug', element: <PublicationPage /> },
      { path: 'kitabxana/:slug/oxu', element: <ReaderPage /> },
      { path: 'media', element: <Built name="media"><MediaListPage /></Built> },
      { path: 'media/:slug', element: <MediaPage /> },
      { path: 'arxiv', element: <Built name="archive"><ArchivePage /></Built> },
      { path: 'arxiv/:slug', element: <ArchiveItemPage /> },
      { path: 'goyce', element: <Built name="goyce"><GoycePage /></Built> },
      { path: 'goyce/:section', element: <Built name="goyce" param="section"><GoycePage /></Built> },
      { path: 'yer/:slug', element: <PlacePage /> },
      { path: 'tedris', element: <Built name="lessons"><LessonsPage /></Built> },
      { path: 'tedris/:slug', element: <LessonPage /> },
      { path: 'xeberler', element: <Built name="news"><NewsListPage /></Built> },
      { path: 'xeberler/:slug', element: <NewsItemPage /> },
      { path: 'haqqinda/:page', element: <Built name="about" param="page"><AboutPage /></Built> },
      { path: 'sehife/:slug', element: <BuilderPage /> },
      { path: 'axtaris', element: <SearchPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
