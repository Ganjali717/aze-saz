import type { AshiqCard, AshiqDetail, HavaCard, Home, ListPage, LinkedHava } from '../api/types';

export const editorial = { sourceStatus: 'checking', rights: 'open', isSample: true, updatedAt: '2026-12-21T00:00:00Z' } as const;

export function ashiqCard(slug: string, displayName: string, extra: Partial<AshiqCard> = {}): AshiqCard {
  return {
    ...editorial,
    id: `ashiq-${slug}`,
    slug,
    displayName,
    name: displayName.replace(/^Aşıq /, ''),
    role: 'ustad',
    period: 'XIX əsr',
    genres: ['qosma'],
    glyph: displayName.replace(/^Aşıq /, '').charAt(0),
    places: [{ slug: 'goyce', name: 'Göyçə', level: 'mahal' }],
    ...extra,
  };
}

export function havaCard(slug: string, name: string, extra: Partial<HavaCard> = {}): HavaCard {
  return { ...editorial, id: `hava-${slug}`, slug, name, group: 'Qrup I', features: ['audio'], durationSec: null, ashiqs: [], ...extra };
}

export function page<T>(items: T[], extra: Partial<ListPage<T>> = {}): ListPage<T> {
  return { items, total: items.length, facets: {}, nextCursor: null, ...extra };
}

export function ashiqDetail(slug: string, displayName: string, extra: Partial<AshiqDetail> = {}): AshiqDetail {
  return {
    ...ashiqCard(slug, displayName),
    letter: displayName.replace(/^Aşıq /, '').charAt(0),
    altNames: [],
    birthYear: null,
    deathYear: null,
    bio: null,
    portrait: null,
    teachers: [],
    students: [],
    family: [],
    instruments: [],
    counts: { poems: 0, havas: 0, media: 0, publications: 0, sources: 0, links: 0 },
    ...extra,
  };
}

export function linkedHava(slug: string, name: string, relation: LinkedHava['relation']): LinkedHava {
  return { ...havaCard(slug, name), relation, relationStatus: 'checking' };
}

export function homeData(extra: Partial<Home> = {}): Home {
  return {
    ashiqs: [ashiqCard('asiq-e', 'Aşıq Ə.')],
    havas: [havaCard('goyce-gulu', 'Göyçə gülü')],
    havaOfWeek: null,
    publications: [],
    media: [],
    news: [],
    counts: {},
    ...extra,
  };
}
