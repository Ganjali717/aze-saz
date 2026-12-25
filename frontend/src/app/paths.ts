// Every public URL of the portal is built here, so pages, nav and tests
// agree on one route table. Clean URLs (ARCHITECTURE §9). Query parameters
// reuse the API names (docs/api/openapi.yaml), so list pages pass them
// through to the API unchanged; `view` is the one UI-only parameter (a
// display mode of a list page, never sent to the API).

type Query = Record<string, string | undefined>;

function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v) params.set(k, v);
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export const paths = {
  home: () => '/',
  ashiqs: (q?: Query) => withQuery('/ashiqlar', q),
  ashiq: (slug: string) => `/ashiq/${slug}`,
  lineage: () => '/ashiqlar/ustad-sagird',
  instruments: () => '/ashiq-aletleri',
  dress: () => '/ashiq-geyimi',
  instrument: (slug: string) => `/ashiq-aletleri/${slug}`,
  havas: (q?: Query) => withQuery('/havalar', q),
  hava: (slug: string) => `/hava/${slug}`,
  notations: (q?: Query) => withQuery('/notlar', q),
  poems: (q?: Query) => withQuery('/seirler', q),
  poem: (slug: string) => `/seir/${slug}`,
  library: (q?: Query) => withQuery('/kitabxana', q),
  publication: (slug: string) => `/kitabxana/${slug}`,
  read: (slug: string) => `/kitabxana/${slug}/oxu`,
  media: (q?: Query) => withQuery('/media', q),
  mediaItem: (slug: string) => `/media/${slug}`,
  archive: (q?: Query) => withQuery('/arxiv', q),
  archiveItem: (slug: string) => `/arxiv/${slug}`,
  goyce: () => '/goyce',
  goyceSection: (section: GoyceSection) => `/goyce/${section}`,
  place: (slug: string) => `/yer/${slug}`,
  lessons: (q?: Query) => withQuery('/tedris', q),
  lesson: (slug: string) => `/tedris/${slug}`,
  news: (q?: Query) => withQuery('/xeberler', q),
  newsItem: (slug: string) => `/xeberler/${slug}`,
  about: (page: AboutPage) => `/haqqinda/${page}`,
  vision: () => '/gorme-rejimi',
  search: (q?: Query) => withQuery('/axtaris', q),
  // CMS (M3): /cms/login is the editors' entry; the CMS chunk arrives in M3.
  cms: () => '/cms',
  cmsLogin: () => '/cms/login',
  cmsJoin: () => '/cms/devet',
  cmsForgot: () => '/cms/forgot',
  cmsReset: () => '/cms/reset',
} as const;

// Sub-sections of «Göyçə», in the order of TZ v2 §3.B.
export const goyceSections = ['umumi', 'rayonlar', 'muhit', 'meclisler', 'xerite', 'fotolar'] as const;
export type GoyceSection = (typeof goyceSections)[number];

// «Haqqında» pages (TZ v2 §3.İ). Content comes from GET /pages/{slug}.
export const aboutPages = ['missiya', 'redaksiya', 'terefdaslar', 'teqdim', 'elaqe', 'huquq'] as const;
export type AboutPage = (typeof aboutPages)[number];
