import type { Home } from '../../../api/types';
import { aboutPages, goyceSections, paths } from '../../../app/paths';
import type { MessageKey } from '../../../i18n/az';
import type { Block, BlockType, PageDoc } from '../../blocks/types';
import type { L10n, NavLinkDoc } from '../../nav/applyMenu';

export type BlockField = 'eyebrow' | 'heading' | 'text' | 'author' | 'rich' | 'media' | 'kind' | 'items' | 'limit' | 'sort' | 'buttons' | 'level' | 'lines';

/** What a block is made of: the list of the server (cms/blocks.go). `needs`
 * must be filled before the page can be published. */
export const BLOCKS: Record<BlockType, { fields: BlockField[]; needs: BlockField[]; once?: boolean }> = {
  main: { fields: [], needs: [], once: true },
  'home-hero': { fields: ['heading', 'text', 'buttons', 'items'], needs: [], once: true },
  'home-search': { fields: [], needs: [], once: true },
  'home-quick': { fields: [], needs: [], once: true },
  'home-week': { fields: [], needs: [], once: true },
  saz: { fields: [], needs: [], once: true },
  lineage: { fields: ['eyebrow', 'heading'], needs: [], once: true },
  map: { fields: ['eyebrow', 'heading', 'text'], needs: [], once: true },
  submit: { fields: [], needs: [], once: true },
  hero: { fields: ['eyebrow', 'heading', 'text', 'media', 'buttons'], needs: ['heading'] },
  text: { fields: ['heading', 'rich'], needs: ['rich'] },
  gallery: { fields: ['heading', 'media'], needs: ['media'] },
  video: { fields: ['heading', 'text', 'media'], needs: ['media'] },
  quote: { fields: ['text', 'author', 'buttons'], needs: ['text'] },
  featured: { fields: ['eyebrow', 'heading', 'kind', 'items', 'buttons'], needs: ['kind', 'items'] },
  list: { fields: ['eyebrow', 'heading', 'kind', 'limit', 'sort', 'buttons'], needs: ['kind', 'limit'] },
  news: { fields: ['eyebrow', 'heading', 'limit', 'buttons'], needs: ['limit'] },
  cta: { fields: ['heading', 'text', 'buttons'], needs: ['heading', 'buttons'] },
  line: { fields: ['heading', 'lines'], needs: ['lines'] },
  banner: { fields: ['text', 'buttons', 'level'], needs: ['text'] },
};

/** Blocks anybody may add, in the order of the menu; the home parts only on
 * the home page. */
export const ADDABLE: BlockType[] = ['text', 'gallery', 'video', 'quote', 'featured', 'list', 'news', 'hero', 'cta', 'line', 'banner', 'saz', 'lineage', 'map', 'submit'];
export const HOME_ONLY: BlockType[] = ['home-hero', 'home-search', 'home-quick', 'home-week'];
/** On these the darker background makes sense. */
export const TINTABLE: BlockType[] = ['text', 'gallery', 'video', 'quote', 'featured', 'list', 'news', 'lineage', 'map'];
export const LIST_KINDS = ['ashiq', 'hava', 'poem', 'publication', 'media', 'archive', 'lesson', 'news', 'instrument', 'place'] as const;

let n = 0;
export const newId = () => `b${Date.now().toString(36)}${(n++).toString(36)}`;

export function newBlock(type: BlockType): Block {
  const b: Block = { id: newId(), type };
  if (type === 'list') return { ...b, kind: 'ashiq', limit: 3, sort: 'new' };
  if (type === 'featured') return { ...b, kind: 'ashiq' };
  if (type === 'news') return { ...b, limit: 3 };
  return b;
}

const text = (l: L10n | undefined): L10n | undefined => {
  if (!l?.az.trim()) return undefined;
  return { az: l.az, ...(l.en?.trim() ? { en: l.en } : {}), ...(l.ru?.trim() ? { ru: l.ru } : {}) };
};
/** Links with a name and an address; the half-typed ones stay on the screen. */
export const links = (l: NavLinkDoc[] | undefined): NavLinkDoc[] => (l ?? []).flatMap((x) => { const label = text(x.label); return label && x.to.trim() ? [{ label, to: x.to.trim() }] : []; });

/** The page as it is sent: without what is empty. */
export function cleanPage(d: PageDoc): PageDoc {
  const title = text(d.title);
  const description = text(d.description);
  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    blocks: d.blocks.map((b) => {
      const out: Record<string, unknown> = { id: b.id, type: b.type };
      if (b.hidden) out.hidden = true;
      if (b.tinted) out.tinted = true;
      for (const f of BLOCKS[b.type].fields) {
        let v: unknown = b[f];
        if (f === 'buttons') v = links(b.buttons);
        else if (f === 'lines') v = (b.lines ?? []).filter((l) => l.text.trim() && l.poemId);
        else if (f === 'eyebrow' || f === 'heading' || f === 'text' || f === 'author') v = text(b[f]);
        if (v === undefined || v === '' || v === 0 || (Array.isArray(v) && v.length === 0)) continue;
        out[f] = v;
      }
      return out as unknown as Block;
    }),
  };
}

/** Fields that must be filled before the page is published. */
export const missing = (b: Block): BlockField[] => {
  if (b.hidden) return [];
  const [c] = cleanPage({ blocks: [b] }).blocks;
  return BLOCKS[b.type].needs.filter((f) => c?.[f] === undefined);
};

/** How many blocks differ from the site: new, changed, moved, gone. */
export function countChanges(a: PageDoc, b: PageDoc): number {
  const was = new Map(b.blocks.map((x) => [x.id, JSON.stringify(x)]));
  const kept = b.blocks.filter((x) => a.blocks.some((y) => y.id === x.id)).map((x) => x.id);
  let changes = b.blocks.length - kept.length;
  let at = 0;
  for (const x of a.blocks) {
    if (!was.has(x.id)) changes += 1;
    else {
      if (was.get(x.id) !== JSON.stringify(x) || kept[at] !== x.id) changes += 1;
      at += 1;
    }
  }
  if (JSON.stringify([a.title, a.description]) !== JSON.stringify([b.title, b.description])) changes += 1;
  return changes;
}

/** The pages of the site that can be rearranged. */
export const SITE_PAGES: { key: string; to: string; label: MessageKey }[] = [
  { key: 'home', to: paths.home(), label: 'cms.site.home' },
  { key: 'ashiqs', to: paths.ashiqs(), label: 'nav.ashiqs' },
  { key: 'lineage', to: paths.lineage(), label: 'nav.ashiqs.lineage' },
  { key: 'instruments', to: paths.instruments(), label: 'nav.ashiqs.instruments' },
  { key: 'havas', to: paths.havas(), label: 'nav.havas' },
  { key: 'notations', to: paths.notations(), label: 'nav.havas.notations' },
  { key: 'poems', to: paths.poems(), label: 'nav.poems' },
  { key: 'library', to: paths.library(), label: 'nav.library' },
  { key: 'media', to: paths.media(), label: 'nav.archive.media' },
  { key: 'archive', to: paths.archive(), label: 'nav.archive.digital' },
  { key: 'goyce', to: paths.goyce(), label: 'nav.goyce' },
  ...goyceSections.map((s) => ({ key: `goyce-${s}`, to: paths.goyceSection(s), label: `nav.goyce.${s}` as MessageKey })),
  { key: 'lessons', to: paths.lessons(), label: 'nav.lessons' },
  { key: 'news', to: paths.news(), label: 'nav.news' },
  ...aboutPages.map((s) => ({ key: `about-${s}`, to: paths.about(s), label: `nav.about.${s}` as MessageKey })),
];

/** The built-in home page as blocks: with the items it shows today. */
export function homeBlocks(h: Home, t: (k: MessageKey) => string): PageDoc {
  const some = (id: string, kind: string, name: 'ashiqs' | 'havas' | 'library' | 'media', items: { id: string }[], to: string, tinted = false): Block[] =>
    items.length
      ? [{ id, type: 'featured', kind, items: items.map((x) => x.id), eyebrow: { az: t(`home.${name}.eyebrow`) }, heading: { az: t(`home.${name}.title`) }, buttons: [{ label: { az: t(`home.${name}.all`) }, to }], ...(tinted ? { tinted } : {}) }]
      : [];
  return {
    blocks: [
      { id: 'giris', type: 'home-hero' },
      { id: 'axtaris', type: 'home-search' },
      { id: 'bolmeler', type: 'home-quick' },
      { id: 'saz', type: 'saz' },
      ...some('ashiqlar', 'ashiq', 'ashiqs', h.ashiqs, paths.ashiqs()),
      { id: 'hefte', type: 'home-week' },
      ...some('havalar', 'hava', 'havas', h.havas, paths.havas()),
      ...some('kitabxana', 'publication', 'library', h.publications, paths.library(), true),
      ...some('media', 'media', 'media', h.media, paths.media()),
      { id: 'xeberler', type: 'news', limit: 3, eyebrow: { az: t('home.news.eyebrow') }, heading: { az: t('home.news.title') }, buttons: [{ label: { az: t('home.news.all') }, to: paths.news() }] },
      { id: 'teqdim', type: 'submit' },
    ],
  };
}

export const builtinPage: PageDoc = { blocks: [{ id: 'main', type: 'main' }] };

export type Template = 'empty' | 'article' | 'gallery' | 'event';
export const TEMPLATES: Record<Template, BlockType[]> = {
  empty: [],
  article: ['hero', 'text', 'quote', 'cta'],
  gallery: ['hero', 'gallery', 'text'],
  event: ['hero', 'text', 'video', 'news', 'cta'],
};

const LETTERS: Record<string, string> = { ə: 'e', ı: 'i', ö: 'o', ü: 'u', ğ: 'g', ş: 's', ç: 'c' };
/** An address from a title: «Fond haqqında» → fond-haqqinda. */
export const slugOf = (s: string) =>
  s.toLocaleLowerCase('az').replace(/[əıöüğşç]/g, (c) => LETTERS[c] ?? c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
