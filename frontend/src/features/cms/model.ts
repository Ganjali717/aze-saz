import type { TaxonomyName } from '../../api/meta';
import type { Role, Workflow } from './api';

// Workflow chips in the order of prototype v2 (FLOW) plus «archived».
export const FLOW: Workflow[] = ['draft', 'in_edit', 'in_review', 'approved', 'published'];

export const KINDS = [
  'ashiq',
  'hava',
  'poem',
  'publication',
  'media',
  'notation',
  'place',
  'source',
  'news',
  'lesson',
  'archive',
  'page',
  'instrument',
  'glossary',
] as const;
export type Kind = (typeof KINDS)[number];

// Can the role publish (prototype: «yalnız Elmi redaktor / Super Admin»)?
export const canPublish = (r: Role) => r === 'super_admin' || r === 'science_editor';
export const canEdit = (r: Role, kind: string) => r !== 'media_archivist' || kind === 'media';

// Long text fields get a textarea; the rest of the strings an input.
export const LONG_FIELDS = new Set([
  'bio',
  'description',
  'body',
  'abstract',
  'lead',
  'transcript',
  'definition',
  'note',
  'citation',
  'origin',
  'history',
]);

/** Long texts with formatting (cms.RichFields on the server). */
export const RICH_FIELDS: Partial<Record<Kind, string>> = {
  ashiq: 'bio',
  hava: 'description',
  publication: 'abstract',
  news: 'body',
  archive: 'description',
  page: 'body',
  instrument: 'description',
};

// Fields the editor never types: computed or owned by the server.
export const READONLY_FIELDS = new Set(['id', 'updatedAt', 'isDraft', 'isSample', 'sourceStatus', 'rights']);

// The empty form of a new item, field by field as in backend
// internal/domain/content.go. It is not copied from an existing item: that
// sent updatedAt "" or an empty YouTube reference, which the server refuses,
// and left only «slug» for a kind without items. e2e-cms checks that no
// field of the domain type is missing here.
export const NEW_FIELDS: Record<Kind, Record<string, unknown>> = {
  ashiq: {
    slug: '', image: null, displayName: '', name: '', letter: '', altNames: [], role: '', period: '', placeId: null, genres: [],
    glyph: '', birthYear: null, deathYear: null, bio: null, portrait: null,
  },
  hava: {
    slug: '', image: null, name: '', altNames: [], group: '', features: [], durationSec: null, mode: null, meter: null, origin: null,
    description: null, tuning: null, poemForm: null, region: null,
  },
  poem: {
    slug: '', title: '', genre: '', topic: null, isEpic: false, chapters: [],
    text: { original: null, transcription: null, normalized: null, published: null, variants: [] },
  },
  publication: { slug: '', image: null, title: '', type: '', authors: [], year: null, field: null, abstract: null, pdfMediaId: null, meta: {} },
  media: {
    slug: '', title: '', type: '', kind: '', durationSec: null, recordedAt: null, transcript: null, license: null,
    licenseUrl: null, author: null, sourceUrl: null,
  },
  notation: { slug: '', title: '', havaId: '', note: null },
  place: {
    slug: '', image: null, name: '', historicalName: null, modernName: null, altNames: [], level: '', parentId: null, mapX: null,
    mapY: null, lat: null, lon: null,
  },
  source: { slug: '', title: '', type: null, citation: null, url: null },
  news: { slug: '', image: null, title: '', category: '', date: null, lead: '', body: null },
  lesson: { slug: '', image: null, title: '', category: '', level: '', steps: [] },
  archive: { slug: '', image: null, title: '', type: '', glyph: '', description: null, date: null },
  page: { slug: '', image: null, section: '', title: '', order: 0, lead: null, body: null, facts: [], lists: [] },
  instrument: { slug: '', image: null, name: '', altNames: [], summary: null, description: null, history: null, tradition: null, strings: null, frets: null, parts: [], images: [] },
  glossary: { slug: '', term: '', definition: null },
};

export const newFields = (kind: string): Record<string, unknown> => structuredClone(kind in NEW_FIELDS ? NEW_FIELDS[kind as Kind] : { slug: '' });

// Fields with a list of values, a select instead of free text. meta: a list
// the database checks; tax: a reference list of the editors, which may stay
// empty.
export interface Choice {
  meta?: 'ashiqRoles' | 'mediaKinds' | 'placeLevels';
  tax?: TaxonomyName;
  values?: { value: string; key: string }[];
}
export const CHOICES: Partial<Record<Kind, Record<string, Choice>>> = {
  ashiq: { role: { meta: 'ashiqRoles' } },
  poem: { genre: { tax: 'poem_genre' } },
  publication: { type: { tax: 'pub_type' } },
  media: { kind: { meta: 'mediaKinds' }, type: { tax: 'media_type' } },
  place: { level: { meta: 'placeLevels' } },
  news: { category: { tax: 'news_category' } },
  lesson: { category: { tax: 'lesson_category' } },
  archive: { type: { tax: 'archive_type' } },
  page: { section: { values: [{ value: 'goyce', key: 'nav.goyce' }, { value: 'haqqinda', key: 'nav.about' }] } },
};

/** Fields that hold the id of another item, chosen by name. */
export const REFS: Partial<Record<Kind, Record<string, Kind>>> = {
  ashiq: { placeId: 'place' },
  notation: { havaId: 'hava' },
  place: { parentId: 'place' },
};

/** What the server works out by itself. */
export const DERIVED: Partial<Record<Kind, readonly string[]>> = { ashiq: ['letter', 'glyph', 'portrait'], instrument: ['images'] };

/** Details of a publication (free keys in the data; these are offered). */
export const PUB_META = ['journal', 'publisher', 'place', 'volume', 'pages', 'doi', 'isbn', 'language', 'url'] as const;

export interface RelationSide {
  type: string;
  /** out: the relation starts at the item being edited. */
  dir: 'out' | 'in';
  other: Kind;
}

// Which kinds each relation connects (domain.relationShapes on the server;
// model.test.ts compares the two).
export const SHAPES: readonly (readonly [string, Kind, Kind])[] = [
  ['teacher_of', 'ashiq', 'ashiq'],
  ['peer_of', 'ashiq', 'ashiq'],
  ['family_of', 'ashiq', 'ashiq'],
  ['created', 'ashiq', 'hava'],
  ['performed', 'ashiq', 'hava'],
  ['attributed', 'ashiq', 'hava'],
  ['author_of', 'ashiq', 'poem'],
  ['author_of', 'ashiq', 'publication'],
  ['sung_to', 'poem', 'hava'],
  ['participant', 'ashiq', 'media'],
  ['recording_of', 'media', 'hava'],
  ['about', 'publication', 'ashiq'],
  ['about', 'publication', 'hava'],
  ['about', 'publication', 'poem'],
  ['about', 'media', 'ashiq'],
  ['located_in', 'ashiq', 'place'],
  ['located_in', 'archive', 'place'],
  ['plays', 'ashiq', 'instrument'],
  ['played_on', 'hava', 'instrument'],
  ['played_on', 'media', 'instrument'],
];

/** The relations an item of the kind may have, its own first. */
export const sidesOf = (kind: string): RelationSide[] => [
  ...SHAPES.filter((s) => s[1] === kind).map(([type, , other]): RelationSide => ({ type, dir: 'out', other })),
  ...SHAPES.filter((s) => s[2] === kind).map(([type, other]): RelationSide => ({ type, dir: 'in', other })),
];

/** A tune is tied to an ashiq only with a source (cms.needSource). */
export const NEEDS_SOURCE = new Set(['created', 'performed', 'attributed']);

export const ROLES: Role[] = ['super_admin', 'science_editor', 'content_editor', 'media_archivist'];
export const SUBMISSION_STATUSES = ['yeni', 'baxilir', 'cavab', 'qebul', 'redd'];

/** Dates that may be marked «naməlum» (cms.UnknownFields on the server). */
export const UNKNOWN_FIELDS: Partial<Record<Kind, readonly string[]>> = {
  ashiq: ['birthYear', 'deathYear'],
  media: ['recordedAt'],
  archive: ['date'],
  news: ['date'],
  publication: ['year'],
};
