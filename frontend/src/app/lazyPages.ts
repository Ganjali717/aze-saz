import { lazy } from 'react';

// Each page is its own chunk; the initial bundle holds only the layout.
export const HomePage = lazy(() => import('../pages/HomePage').then((m) => ({ default: m.HomePage })));
export const BuilderPage = lazy(() => import('../pages/BuilderPage').then((m) => ({ default: m.BuilderPage })));
export const VisionPage = lazy(() => import('../pages/VisionPage').then((m) => ({ default: m.VisionPage })));
export const NotFoundPage = lazy(() => import('../pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
export const SectionStubPage = lazy(() =>
  import('../pages/SectionStubPage').then((m) => ({ default: m.SectionStubPage })),
);
export const AshiqsPage = lazy(() => import('../pages/AshiqsPage').then((m) => ({ default: m.AshiqsPage })));
export const AshiqPage = lazy(() => import('../pages/AshiqPage').then((m) => ({ default: m.AshiqPage })));
export const LineagePage = lazy(() => import('../pages/LineagePage').then((m) => ({ default: m.LineagePage })));
export const InstrumentsPage = lazy(() => import('../pages/InstrumentsPage').then((m) => ({ default: m.InstrumentsPage })));
export const DressPage = lazy(() => import('../pages/DressPage').then((m) => ({ default: m.DressPage })));
export const InstrumentPage = lazy(() => import('../pages/InstrumentPage').then((m) => ({ default: m.InstrumentPage })));
export const HavasPage = lazy(() => import('../pages/HavasPage').then((m) => ({ default: m.HavasPage })));
export const HavaPage = lazy(() => import('../pages/HavaPage').then((m) => ({ default: m.HavaPage })));
export const PoemsPage = lazy(() => import('../pages/PoemsPage').then((m) => ({ default: m.PoemsPage })));
export const PoemPage = lazy(() => import('../pages/PoemPage').then((m) => ({ default: m.PoemPage })));
export const NotationsPage = lazy(() => import('../pages/NotationsPage').then((m) => ({ default: m.NotationsPage })));
export const LibraryPage = lazy(() => import('../pages/LibraryPage').then((m) => ({ default: m.LibraryPage })));
export const PublicationPage = lazy(() => import('../pages/PublicationPage').then((m) => ({ default: m.PublicationPage })));
export const MediaListPage = lazy(() => import('../pages/MediaListPage').then((m) => ({ default: m.MediaListPage })));
export const MediaPage = lazy(() => import('../pages/MediaPage').then((m) => ({ default: m.MediaPage })));
export const ArchivePage = lazy(() => import('../pages/ArchivePage').then((m) => ({ default: m.ArchivePage })));
export const ArchiveItemPage = lazy(() => import('../pages/ArchiveItemPage').then((m) => ({ default: m.ArchiveItemPage })));
export const GoycePage = lazy(() => import('../pages/GoycePage').then((m) => ({ default: m.GoycePage })));
export const PlacePage = lazy(() => import('../pages/PlacePage').then((m) => ({ default: m.PlacePage })));
export const LessonsPage = lazy(() => import('../pages/LessonsPage').then((m) => ({ default: m.LessonsPage })));
export const LessonPage = lazy(() => import('../pages/LessonPage').then((m) => ({ default: m.LessonPage })));
export const NewsListPage = lazy(() => import('../pages/NewsListPage').then((m) => ({ default: m.NewsListPage })));
export const NewsItemPage = lazy(() => import('../pages/NewsItemPage').then((m) => ({ default: m.NewsItemPage })));
export const AboutPage = lazy(() => import('../pages/AboutPage').then((m) => ({ default: m.AboutPage })));
export const SearchPage = lazy(() => import('../pages/SearchPage').then((m) => ({ default: m.SearchPage })));
export const CmsPage = lazy(() => import('../features/cms/CmsApp').then((m) => ({ default: m.CmsApp })));
