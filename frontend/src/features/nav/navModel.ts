import type { Meta, Taxonomy, TaxonomyName } from '../../api/meta';
import type { Lang } from '../../i18n/translate';
import type { MessageKey } from '../../i18n/az';
import { aboutPages, goyceSections, paths } from '../../app/paths';

// A menu link. `label` is either an i18n key (static sub-sections) or a
// ready string (taxonomy labels from /meta, already localized).
export interface NavLink {
  to: string;
  label: { key: MessageKey } | { text: string };
  disabled?: boolean;
}

export interface NavSection {
  // A built-in NavSectionId, or an editor-made section (CMS «Menyu»).
  id: string;
  label: MessageKey;
  // Editors' label (CMS), shown instead of label.
  text?: string;
  to: string;
  // URL prefixes that mark this section as active (see sectionFor).
  match: readonly string[];
  links: NavLink[];
}

export type NavSectionId =
  | 'ashiqs'
  | 'havas'
  | 'poems'
  | 'library'
  | 'archive'
  | 'goyce'
  | 'lessons'
  | 'news'
  | 'about';

const key = (k: MessageKey): NavLink['label'] => ({ key: k });

function taxonomyLinks(
  meta: Meta | undefined,
  name: TaxonomyName,
  lang: Lang,
  to: (slug: string) => string,
): NavLink[] {
  const items: Taxonomy[] = meta?.taxonomies[name] ?? [];
  return items.map((t) => ({ to: to(t.slug), label: { text: t.label[lang] ?? t.label.az } }));
}

// The 9 sections of TZ v2 §1, in order. Taxonomy-driven sub-items (poem
// genres, publication types, …) come from /meta so «Digər» and any new
// category appear without a frontend change; until /meta arrives those
// menus show only their static links.
export function buildNav(meta: Meta | undefined, lang: Lang): NavSection[] {
  return [
    {
      id: 'ashiqs',
      label: 'nav.ashiqs',
      to: paths.ashiqs(),
      match: ['/ashiqlar', '/ashiq/', '/ashiq-aletleri'],
      links: [
        { to: paths.ashiqs(), label: key('nav.ashiqs.list') },
        { to: paths.ashiqs({ role: 'ustad' }), label: key('nav.ashiqs.masters') },
        { to: paths.lineage(), label: key('nav.ashiqs.lineage') },
        { to: paths.ashiqs({ view: 'period' }), label: key('nav.ashiqs.periods') },
        { to: paths.instruments(), label: key('nav.ashiqs.instruments') },
      ],
    },
    {
      id: 'havas',
      label: 'nav.havas',
      to: paths.havas(),
      match: ['/havalar', '/hava/', '/notlar'],
      links: [
        { to: paths.havas(), label: key('nav.havas.catalog') },
        { to: paths.havas({ view: 'passport' }), label: key('nav.havas.passports') },
        { to: paths.havas({ feature: 'audio' }), label: key('nav.havas.audio') },
        { to: paths.havas({ feature: 'video' }), label: key('nav.havas.video') },
        { to: paths.notations(), label: key('nav.havas.notations') },
        { to: paths.havas({ feature: 'scholarly' }), label: key('nav.havas.analysis') },
      ],
    },
    {
      id: 'poems',
      label: 'nav.poems',
      to: paths.poems(),
      match: ['/seirler', '/seir/'],
      links: [
        ...taxonomyLinks(meta, 'poem_genre', lang, (genre) => paths.poems({ genre })),
        { to: paths.poems({ view: 'topic' }), label: key('nav.poems.byTopic') },
      ],
    },
    {
      id: 'library',
      label: 'nav.library',
      to: paths.library(),
      match: ['/kitabxana'],
      links: taxonomyLinks(meta, 'pub_type', lang, (type) => paths.library({ type })),
    },
    {
      id: 'archive',
      label: 'nav.archive',
      to: paths.media(),
      match: ['/media', '/arxiv'],
      links: [
        { to: paths.media(), label: key('nav.archive.media') },
        ...taxonomyLinks(meta, 'media_type', lang, (type) => paths.media({ type })),
        { to: paths.archive(), label: key('nav.archive.digital') },
      ],
    },
    {
      id: 'goyce',
      label: 'nav.goyce',
      to: paths.goyce(),
      match: ['/goyce', '/yer/'],
      links: goyceSections.map((s) => ({
        to: paths.goyceSection(s),
        label: key(`nav.goyce.${s}`),
        // TZ v2 §3.B.5: the map stays in the structure but is closed.
        disabled: s === 'xerite',
      })),
    },
    {
      id: 'lessons',
      label: 'nav.lessons',
      to: paths.lessons(),
      match: ['/tedris'],
      links: taxonomyLinks(meta, 'lesson_category', lang, (category) => paths.lessons({ category })),
    },
    {
      id: 'news',
      label: 'nav.news',
      to: paths.news(),
      match: ['/xeberler'],
      links: taxonomyLinks(meta, 'news_category', lang, (category) => paths.news({ category })),
    },
    {
      id: 'about',
      label: 'nav.about',
      to: paths.about('missiya'),
      match: ['/haqqinda'],
      links: aboutPages.map((p) => ({ to: paths.about(p), label: key(`nav.about.${p}`) })),
    },
  ];
}

// The section a pathname belongs to, or null (home, search, 404).
export function sectionFor(pathname: string, nav: readonly NavSection[]): string | null {
  for (const s of nav) {
    for (const m of s.match) {
      if (m.endsWith('/') ? pathname.startsWith(m) : pathname === m || pathname.startsWith(`${m}/`)) {
        return s.id;
      }
    }
  }
  return null;
}
