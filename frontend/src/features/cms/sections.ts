import type { MessageKey } from '../../i18n/az';
import type { Role } from './api';

export type IconName = 'board' | 'items' | 'media' | 'site' | 'inbox' | 'team' | 'settings' | 'translate' | 'search' | 'menu' | 'fold';

export interface Section {
  /** Path segment after /cms/. */
  id: string;
  label: MessageKey;
}

/** One entry of the navigation rail (mockup V2Lovhe / A02–A18). Screens that
 * the mockups open from inside a section are its tabs. */
export interface NavEntry extends Section {
  icon: IconName;
  /** The part of the panel it stands in; the board stands above them. */
  group?: 'content' | 'site' | 'office';
  tabs?: readonly Section[];
  /** Other paths that belong to the entry (the editor). */
  also?: readonly string[];
  /** Shown to these roles only; the server checks every request anyway. */
  roles?: readonly Role[];
}

/** The builder of the site: super_admin only, as on the server. */
const SITE = ['menyu', 'futer', 'ust-zolaq', 'sehifeler', 'ana-sehife', 'tema'];
const PUBLISHERS: readonly Role[] = ['super_admin', 'science_editor'];

export const NAV: readonly NavEntry[] = [
  { id: 'panel', icon: 'board', label: 'cms.rail.board' },
  {
    id: 'material',
    icon: 'items',
    group: 'content',
    label: 'cms.nav.material',
    also: ['yeni'],
    tabs: [
      { id: 'material', label: 'cms.nav.material' },
      { id: 'secere', label: 'cms.nav.lineage' },
      { id: 'zibil', label: 'cms.nav.trash' },
    ],
  },
  { id: 'media', icon: 'media', group: 'content', label: 'cms.rail.media' },
  {
    id: 'menyu',
    icon: 'site',
    group: 'site',
    label: 'cms.rail.site',
    roles: PUBLISHERS,
    tabs: [
      { id: 'menyu', label: 'cms.menus.menu' },
      { id: 'futer', label: 'cms.menus.footer' },
      { id: 'ust-zolaq', label: 'cms.menus.topbar' },
      { id: 'sehifeler', label: 'cms.nav.pages' },
      { id: 'ana-sehife', label: 'cms.nav.home' },
      { id: 'tema', label: 'cms.nav.theme' },
      { id: 'seo', label: 'cms.nav.seo' },
    ],
  },
  { id: 'moderasiya', icon: 'inbox', group: 'office', label: 'cms.rail.inbox', roles: ['super_admin', 'science_editor', 'content_editor'] },
  { id: 'istifadeci', icon: 'team', group: 'office', label: 'cms.rail.team', roles: ['super_admin'] },
  { id: 'tercume', icon: 'translate', group: 'office', label: 'cms.rail.translate', roles: ['super_admin', 'science_editor', 'content_editor'], tabs: [{ id: 'tercume', label: 'cms.nav.tercume' }] },
  {
    id: 'ayarlar',
    icon: 'settings',
    group: 'office',
    label: 'cms.nav.settings',
    roles: PUBLISHERS,
    tabs: [
      { id: 'ayarlar', label: 'cms.nav.settings' },
      { id: 'audit', label: 'cms.nav.audit' },
    ],
  },
];

/** What a role sees. A tab the role may not open is left out as well. */
export function navFor(role: Role): NavEntry[] {
  const allowed = (id: string) => {
    if (id === 'zibil' || id === 'seo' || id === 'audit') return PUBLISHERS.includes(role);
    if (SITE.includes(id)) return role === 'super_admin';
    return true;
  };
  return NAV.filter((e) => !e.roles || e.roles.includes(role)).map((e) => {
    const tabs = e.tabs?.filter((x) => allowed(x.id));
    // The entry leads to the first screen the role may open.
    return tabs ? { ...e, id: tabs[0]?.id ?? e.id, tabs } : e;
  });
}

/** Every screen, flat: the command palette and the page titles. */
export const flat = (nav: readonly NavEntry[]): Section[] => nav.flatMap((e) => e.tabs ?? [e]);

export const entryOf = (nav: readonly NavEntry[], segment: string): NavEntry | undefined =>
  nav.find((e) => e.id === segment || e.also?.includes(segment) || e.tabs?.some((x) => x.id === segment));
