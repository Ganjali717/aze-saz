import type { QueryClient } from '@tanstack/react-query';
import { matchPath } from 'react-router-dom';
import { queries } from '../api/queries';
import { aboutPageSlug, goycePageSlug } from '../features/about/pages';
import type { AboutPage, GoyceSection } from './paths';

// Prefetch failures are ignored: the page's own query reports errors.
const noop = () => undefined;

// On the first load, start the page's main API request together with the
// lazy page chunk instead of after it (cuts one round trip off LCP).
const table: [pattern: string, run: (client: QueryClient, params: Record<string, string | undefined>) => Promise<void>][] = [
  ['/', (c) => Promise.all([c.query(queries.home()).then(noop, noop), c.query(queries.instrument('saz')).then(noop, noop)]).then(() => undefined)],
  ['/ashiq/:slug', (c, p) => (p.slug ? c.query(queries.ashiq(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/hava/:slug', (c, p) => (p.slug ? c.query(queries.hava(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/seir/:slug', (c, p) => (p.slug ? c.query(queries.poem(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/kitabxana/:slug', (c, p) => (p.slug ? c.query(queries.publication(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/media/:slug', (c, p) => (p.slug ? c.query(queries.media(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/arxiv/:slug', (c, p) => (p.slug ? c.query(queries.archive(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/tedris/:slug', (c, p) => (p.slug ? c.query(queries.lesson(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/xeberler/:slug', (c, p) => (p.slug ? c.query(queries.news(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/yer/:slug', (c, p) => (p.slug ? c.query(queries.place(p.slug)).then(noop, noop) : Promise.resolve())],
  ['/goyce', (c) => c.query(queries.page('goyce-umumi-melumat')).then(noop, noop)],
  [
    '/goyce/:section',
    (c, p) => {
      if (p.section === 'rayonlar')
        return Promise.all([c.query(queries.places()), c.query(queries.ashiqsPerPlace())]).then(noop, noop);
      if (p.section === 'fotolar') return c.query(queries.images()).then(noop, noop);
      const slug = goycePageSlug[p.section as GoyceSection];
      const extra = p.section === 'muhit' ? c.query(queries.goyceHavas()) : Promise.resolve();
      return slug ? Promise.all([c.query(queries.page(slug)), extra]).then(noop, noop) : Promise.resolve();
    },
  ],
  [
    '/haqqinda/:page',
    (c, p) => {
      const slug = aboutPageSlug[p.page as AboutPage] as string | undefined;
      return slug ? c.query(queries.page(slug)).then(noop, noop) : Promise.resolve();
    },
  ],
  ['/ashiqlar/ustad-sagird', (c) => c.query(queries.lineage()).then(noop, noop)],
  ['/ashiq-aletleri/:slug', (c, p) => (p.slug ? c.query(queries.instrument(p.slug)).then(noop, noop) : Promise.resolve())],
];

export function prefetchForPath(client: QueryClient, pathname: string, search = ''): void {
  client.query(queries.meta()).then(noop, noop);
  if (pathname === '/axtaris') {
    // The «Hamısı» query feeds both the results and the category counts.
    const q = (new URLSearchParams(search).get('q') ?? '').trim();
    if (q.length >= 2) client.query(queries.search(q, undefined)).then(noop, noop);
    return;
  }
  for (const [pattern, run] of table) {
    const m = matchPath(pattern, pathname);
    if (m) {
      void run(client, m.params);
      return;
    }
  }
}
