import type { Lang } from '../../i18n/translate';
import type { NavLink, NavSection } from './navModel';

// Documents editors change in the CMS («Menyu»); they mirror backend
// cms.MenuDoc, FooterDoc and TopbarDoc.
export interface L10n {
  az: string;
  en?: string;
  ru?: string;
}

export interface NavLinkDoc {
  label: L10n;
  to: string;
}

export interface MenuSectionDoc {
  id: string;
  hidden?: boolean;
  label?: L10n;
  to?: string;
  hide?: string[];
  add?: NavLinkDoc[];
}

export interface MenuDoc {
  sections?: MenuSectionDoc[];
}

export interface FooterDoc {
  about?: L10n;
  columns?: { title: L10n; links: NavLinkDoc[] }[];
}

export interface TopbarDoc {
  links?: NavLinkDoc[];
}

export function pick(l: L10n, lang: Lang): string {
  return (lang === 'en' ? l.en : lang === 'ru' ? l.ru : undefined) ?? l.az;
}

export const isExternal = (to: string) => to.startsWith('https://');

// applyMenu puts the editors' menu over the built-in one: sections in the
// document's order (built-in sections it does not mention keep their
// place after them), hidden ones left out, labels and links replaced,
// mega-menu links hidden or added, custom sections added. A document that
// does not parse changes nothing.
export function applyMenu(nav: NavSection[], doc: unknown, lang: Lang): NavSection[] {
  const sections = (doc as MenuDoc | null)?.sections;
  if (!Array.isArray(sections)) return nav;
  const byId = new Map(nav.map((s) => [s.id, s]));
  const out: NavSection[] = [];
  const used = new Set<string>();
  for (const d of sections) {
    if (typeof d.id !== 'string' || used.has(d.id)) continue;
    used.add(d.id);
    const base = byId.get(d.id);
    if (d.hidden) continue;
    if (!base) {
      if (!d.label || !d.to) continue; // a custom section needs both
      out.push({
        id: d.id,
        label: 'nav.about',
        text: pick(d.label, lang),
        to: d.to,
        match: [],
        links: (d.add ?? []).map(toLink(lang)),
      });
      continue;
    }
    const hide = new Set(d.hide ?? []);
    out.push({
      ...base,
      text: d.label ? pick(d.label, lang) : base.text,
      to: d.to ?? base.to,
      links: [...base.links.filter((l) => !hide.has(l.to)), ...(d.add ?? []).map(toLink(lang))],
    });
  }
  for (const s of nav) if (!used.has(s.id)) out.push(s);
  return out;
}

const toLink =
  (lang: Lang) =>
  (l: NavLinkDoc): NavLink => ({ to: l.to, label: { text: pick(l.label, lang) } });
