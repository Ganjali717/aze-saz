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
]);

/** Long texts with formatting (cms.RichFields on the server). */
export const RICH_FIELDS: Partial<Record<Kind, string>> = {
  ashiq: 'bio',
  hava: 'description',
  publication: 'abstract',
  news: 'body',
  archive: 'description',
  page: 'body',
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
    slug: '', displayName: '', name: '', letter: '', altNames: [], role: '', period: '', placeId: null, genres: [],
    glyph: '', birthYear: null, deathYear: null, bio: null, portrait: null,
  },
  hava: {
    slug: '', name: '', altNames: [], group: '', features: [], durationSec: null, mode: null, meter: null, origin: null,
    description: null, tuning: null, poemForm: null, region: null,
  },
  poem: {
    slug: '', title: '', genre: '', topic: null, isEpic: false, chapters: [],
    text: { original: null, transcription: null, normalized: null, published: null, variants: [] },
  },
  publication: { slug: '', title: '', type: '', authors: [], year: null, field: null, abstract: null, meta: {} },
  media: {
    slug: '', title: '', type: '', kind: '', durationSec: null, recordedAt: null, transcript: null, license: null,
    licenseUrl: null, author: null, sourceUrl: null,
  },
  notation: { slug: '', title: '', havaId: '', note: null },
  place: {
    slug: '', name: '', historicalName: null, modernName: null, altNames: [], level: '', parentId: null, mapX: null,
    mapY: null, lat: null, lon: null,
  },
  source: { slug: '', title: '', type: null, citation: null, url: null },
  news: { slug: '', title: '', category: '', date: null, lead: '', body: null },
  lesson: { slug: '', title: '', category: '', level: '', steps: [] },
  archive: { slug: '', title: '', type: '', glyph: '', description: null, date: null },
  page: { slug: '', section: '', title: '', order: 0, lead: null, body: null, facts: [], lists: [] },
  instrument: { slug: '', name: '', altNames: [], tradition: null, strings: null, frets: null, parts: [], images: [] },
  glossary: { slug: '', term: '', definition: null },
};

export const newFields = (kind: string): Record<string, unknown> => structuredClone(kind in NEW_FIELDS ? NEW_FIELDS[kind as Kind] : { slug: '' });

// Fields with a closed list of values the database checks: a required
// select instead of free text. meta names the list of GET /meta.
export const ENUM_FIELDS: Partial<Record<Kind, { field: string; meta?: 'ashiqRoles' | 'mediaKinds' | 'placeLevels'; values?: { value: string; key: string }[] }>> = {
  ashiq: { field: 'role', meta: 'ashiqRoles' },
  media: { field: 'kind', meta: 'mediaKinds' },
  place: { field: 'level', meta: 'placeLevels' },
  page: { field: 'section', values: [{ value: 'goyce', key: 'nav.goyce' }, { value: 'haqqinda', key: 'nav.about' }] },
};

export const RELATION_TYPES = [
  'teacher_of',
  'family_of',
  'created',
  'performed',
  'attributed',
  'author_of',
  'sung_to',
  'participant',
  'recording_of',
  'about',
  'located_in',
  'plays',
  'played_on',
];

export const ROLES: Role[] = ['super_admin', 'science_editor', 'content_editor', 'media_archivist'];
export const SUBMISSION_STATUSES = ['yeni', 'baxilir', 'qebul', 'redd'];

/** Dates that may be marked «naməlum» (cms.UnknownFields on the server). */
export const UNKNOWN_FIELDS: Partial<Record<Kind, readonly string[]>> = {
  ashiq: ['birthYear', 'deathYear'],
  media: ['recordedAt'],
  archive: ['date'],
  news: ['date'],
  publication: ['year'],
};
