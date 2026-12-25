import type { Meta, Taxonomy, TaxonomyName } from '../../api/meta';
import type { Lang } from '../../i18n/translate';
import { az, type MessageKey } from '../../i18n/az';
import { aboutPages, goyceSections, paths } from '../../app/paths';

// A menu link. `label` is either an i18n key (static sub-sections) or a
// ready string (taxonomy labels from /meta, already localized).
export interface NavLink {
  to: string;
  label: { key: MessageKey } | { text: string };
  /** The entries that follow one another under this word belong together. */
  group?: MessageKey;
  /** A line about it; `count`: a number of /home with its word before it. */
  hint?: { key: MessageKey; count?: [name: string, word: MessageKey] };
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

/** The line about an entry; an entry added in the CMS has none. */
function hintOf(name: string, count?: [string, MessageKey]): Pick<NavLink, 'hint'> {
  const k = `nav.hint.${name}`;
  return k in az ? { hint: { key: k as MessageKey, count } } : {};
}

function taxonomyLinks(
  meta: Meta | undefined,
  name: TaxonomyName,
  lang: Lang,
  to: (slug: string) => string,
): NavLink[] {
  const items: Taxonomy[] = meta?.taxonomies[name] ?? [];
  return items.map((t) => ({ to: to(t.slug), label: { text: t.label[lang] ?? t.label.az }, ...hintOf(`${name}.${t.slug}`) }));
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
      match: ['/ashiqlar', '/ashiq/', '/ashiq-aletleri', '/ashiq-geyimi'],
      links: [
        { to: paths.ashiqs(), label: key('nav.ashiqs.list'), ...hintOf('ashiqs.list', ['ashiqs', 'home.lead.ashiqs']) },
        { to: paths.ashiqs({ role: 'ustad' }), label: key('nav.ashiqs.masters'), ...hintOf('ashiqs.masters') },
        { to: paths.lineage(), label: key('nav.ashiqs.lineage'), ...hintOf('ashiqs.lineage') },
        { to: paths.ashiqs({ view: 'period' }), label: key('nav.ashiqs.periods'), ...hintOf('ashiqs.periods') },
        { to: paths.instruments(), label: key('nav.ashiqs.tools'), group: 'nav.ashiqs.instruments', ...hintOf('ashiqs.instruments') },
        { to: paths.dress(), label: key('dress.title'), group: 'nav.ashiqs.instruments', ...hintOf('ashiqs.dress') },
      ],
    },
    {
      id: 'havas',
      label: 'nav.havas',
      to: paths.havas(),
      match: ['/havalar', '/hava/', '/notlar'],
      links: [
        { to: paths.havas(), label: key('nav.havas.catalog'), ...hintOf('havas.catalog', ['havas', 'home.lead.havas']) },
        { to: paths.havas({ view: 'passport' }), label: key('nav.havas.passports'), ...hintOf('havas.passports') },
        { to: paths.havas({ feature: 'audio' }), label: key('nav.havas.audio'), ...hintOf('havas.audio') },
        { to: paths.havas({ feature: 'video' }), label: key('nav.havas.video'), ...hintOf('havas.video') },
        { to: paths.notations(), label: key('nav.havas.notations'), ...hintOf('havas.notations') },
        { to: paths.havas({ feature: 'scholarly' }), label: key('nav.havas.analysis'), ...hintOf('havas.analysis') },
      ],
    },
    {
      id: 'poems',
      label: 'nav.poems',
      to: paths.poems(),
      match: ['/seirler', '/seir/'],
      links: [
        ...taxonomyLinks(meta, 'poem_genre', lang, (genre) => paths.poems({ genre })),
        { to: paths.poems({ view: 'topic' }), label: key('nav.poems.byTopic'), ...hintOf('poems.byTopic') },
      ],
    },
    {
      id: 'library',
      label: 'nav.library',
      to: paths.library(),
      match: ['/kitabxana'],
      links: [
        { to: paths.library(), label: key('library.title'), ...hintOf('library.all', ['publications', 'home.quick.records']) },
        { to: paths.library({ group: 'kitablar' }), label: key('library.books') },
        { to: paths.library({ group: 'meqaleler' }), label: key('library.articles') },
        ...taxonomyLinks(meta, 'pub_type', lang, (type) => paths.library({ type })),
      ],
    },
    {
      id: 'archive',
      label: 'nav.archive',
      to: paths.media(),
      match: ['/media', '/arxiv'],
      links: [
        { to: paths.media(), label: key('nav.archive.media'), ...hintOf('archive.media', ['media', 'home.quick.materials']) },
        ...taxonomyLinks(meta, 'media_type', lang, (type) => paths.media({ type })),
        { to: paths.archive(), label: key('nav.archive.digital'), ...hintOf('archive.digital') },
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
        ...hintOf(`goyce.${s}`),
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
