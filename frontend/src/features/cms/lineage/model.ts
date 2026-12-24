import type { AshiqCard, Lineage, SourceStatus } from '../../../api/types';
import type { Edge } from '../../ashiqs/lineage';

export type LinkType = 'teacher_of' | 'family_of' | 'peer_of';
export type LinkState = 'live' | 'new' | 'changed' | 'removed' | 'suggested';

export interface BuilderAshiq {
  id: string;
  slug: string;
  displayName: string;
  glyph: string;
  period: string;
  place: string;
  birthYear: number | null;
  deathYear: number | null;
  workflow: string;
}
export interface BuilderLink {
  id: string;
  relationId: string;
  state: LinkState;
  type: LinkType;
  from: string;
  to: string;
  sourceId: string | null;
  page: string | null;
  status: SourceStatus;
  note: string | null;
  years: string | null;
  snippet: string;
  actorEmail: string;
}
export interface Warning {
  kind: 'cycle' | 'older' | 'twice' | 'nosource' | 'hidden' | 'alone';
  bad: boolean;
  ashiqs: string[];
  link?: string;
}
export interface BuilderDoc {
  ashiqs: BuilderAshiq[];
  links: BuilderLink[];
  suggestions: BuilderLink[];
  pins: Record<string, number>;
  pinsChanged: boolean;
  warnings: Warning[];
  versions: { n: number; links: number; actorEmail: string; at: string }[];
  sources: Record<string, string>;
  hideUnproven: boolean;
}

/** What the form edits; `from` or `to` is empty until somebody is chosen. */
export interface LinkForm {
  id: string;
  type: LinkType;
  from: string;
  to: string;
  sourceId: string;
  sourceTitle: string;
  page: string;
  status: 'confirmed' | 'checking';
  note: string;
  years: string;
  snippet: string;
}
export const emptyForm = (x: Partial<LinkForm> = {}): LinkForm => ({ id: '', type: 'teacher_of', from: '', to: '', sourceId: '', sourceTitle: '', page: '', status: 'confirmed', note: '', years: '', snippet: '', ...x });
export const formOf = (l: BuilderLink, sources: Record<string, string>): LinkForm => ({
  id: l.id, type: l.type, from: l.from, to: l.to, sourceId: l.sourceId ?? '', sourceTitle: sources[l.sourceId ?? ''] ?? '', page: l.page ?? '',
  status: l.status === 'confirmed' ? 'confirmed' : 'checking', note: l.note ?? '', years: l.years ?? '', snippet: l.snippet,
});

const cardOf = (a: BuilderAshiq): AshiqCard => ({
  id: a.id, slug: a.slug, displayName: a.displayName, name: a.displayName, role: '', period: a.period || null, genres: [], glyph: a.glyph,
  places: a.place ? [{ slug: '', name: a.place, level: 'kend' }] : [], birthYear: a.birthYear, deathYear: a.deathYear,
  sourceStatus: 'checking', rights: 'open', isSample: false, updatedAt: '',
});

/** An edge of the site's drawing that knows the link of the builder. */
export interface BuilderEdge extends Edge {
  link?: BuilderLink;
}

/** The builder's picture as the site draws it. `site`: only what visitors
 * will see after publishing. */
export function drawing(d: BuilderDoc, site = false): Lineage {
  const by = new Map(d.ashiqs.map((a) => [a.id, a]));
  const shown = (id: string) => !site || by.get(id)?.workflow === 'published';
  const edges = d.links.flatMap((l): BuilderEdge[] => {
    const [from, to] = [by.get(l.from), by.get(l.to)];
    if (!from || !to || !shown(l.from) || !shown(l.to)) return [];
    if (site && (l.state === 'removed' || (d.hideUnproven && (l.status !== 'confirmed' || !l.sourceId)))) return [];
    const title = d.sources[l.sourceId ?? ''];
    return [{ from: from.slug, to: to.slug, type: l.type, status: l.status, page: l.page, years: l.years, source: title === undefined ? null : { title, citation: null, url: null }, link: l }];
  });
  const pins = Object.fromEntries(Object.entries(d.pins).flatMap(([id, row]) => { const a = by.get(id); return a ? [[a.slug, row]] : []; }));
  return { nodes: d.ashiqs.filter((a) => shown(a.id)).map(cardOf), edges, pins };
}

/** Drafts wait: links or fixed rows. */
export const changesOf = (d: BuilderDoc) => d.links.filter((l) => l.state !== 'live');
