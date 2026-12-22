import { paths } from '../../app/paths';

// Public page of an item, for the SEO preview and "open on site" (mirrors
// backend domain.PublicPath). Kinds without a page of their own: null.
const pageOf: Record<string, ((slug: string) => string) | undefined> = {
  ashiq: paths.ashiq,
  instrument: paths.instrument,
  hava: paths.hava,
  poem: paths.poem,
  publication: paths.publication,
  media: paths.mediaItem,
  archive: paths.archiveItem,
  place: paths.place,
  lesson: paths.lesson,
  news: paths.newsItem,
};

export function publicPath(kind: string, slug: string): string | null {
  const f = pageOf[kind];
  return f && slug ? f(slug) : null;
}
