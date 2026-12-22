import type { AshiqCard, AshiqDetail, HavaCard, HavaDetail, Home, ListPage, LinkedHava, Poem } from '../api/types';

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
  return { ...editorial, id: `hava-${slug}`, slug, name, group: 'Qrup I', features: ['audio'], durationSec: null, tuning: null, poemForm: null, region: null, ashiqs: [], ...extra };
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
    ashiqs: [ashiqCard('numune-asiq-1', 'Nümunə aşıq 1')],
    havas: [havaCard('goyce-gulu', 'Göyçə gülü')],
    havaOfWeek: null,
    publications: [],
    media: [],
    news: [],
    counts: {},
    ...extra,
  };
}

export function havaDetail(slug: string, name: string, extra: Partial<HavaDetail> = {}): HavaDetail {
  return {
    ...havaCard(slug, name),
    altNames: [],
    mode: null,
    meter: null,
    origin: null,
    description: null,
    instruments: [],
    counts: { recordings: 0, notations: 0, poems: 0, publications: 0, sources: 0 },
    prev: null,
    next: null,
    ...extra,
  };
}

export function poem(slug: string, title: string, extra: Partial<Poem> = {}): Poem {
  return {
    ...editorial,
    id: `poem-${slug}`,
    slug,
    title,
    genre: 'qosma',
    topic: 'Vətən',
    isEpic: false,
    chapters: [],
    text: { original: null, transcription: null, normalized: null, published: null, variants: [] },
    author: { slug: 'numune-asiq-1', displayName: 'Nümunə aşıq 1', glyph: 'Ə', sourceStatus: 'checking', isSample: true },
    hava: { slug: 'goyce-gulu', name: 'Göyçə gülü' },
    ...extra,
  };
}
