import { paths } from '../../app/paths';
import { aboutPageSlug, goycePageSlug } from '../about/pages';

const pageUrl: Record<string, string> = {};
for (const [short, slug] of Object.entries(aboutPageSlug)) pageUrl[slug] = `/haqqinda/${short}`;
for (const [short, slug] of Object.entries(goycePageSlug)) pageUrl[slug] = `/goyce/${short}`;

// Portal URL of a search hit (SearchHit.kind → route table in paths.ts).
export function hitPath(kind: string, slug: string): string {
  switch (kind) {
    case 'ashiq':
      return paths.ashiq(slug);
    case 'hava':
      return paths.hava(slug);
    case 'poem':
      return paths.poem(slug);
    case 'publication':
      return paths.publication(slug);
    case 'media':
      return paths.mediaItem(slug);
    case 'notation':
      return paths.notations();
    case 'place':
      return paths.place(slug);
    case 'lesson':
      return paths.lesson(slug);
    case 'archive':
      return paths.archiveItem(slug);
    case 'news':
      return paths.newsItem(slug);
    case 'instrument':
      return paths.instrument(slug);
    case 'page':
      return pageUrl[slug] ?? paths.home();
    default:
      return paths.search({ q: slug });
  }
}
