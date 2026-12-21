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

// Fields the editor never types: computed or owned by the server.
export const READONLY_FIELDS = new Set(['id', 'updatedAt', 'isDraft', 'isSample', 'sourceStatus', 'rights']);

// A new item starts from the shape of an existing one of its kind with
// every value emptied, so the form always matches the domain type.
export function blank(v: unknown): unknown {
  if (Array.isArray(v)) return [];
  if (v === null) return null;
  if (typeof v === 'string') return '';
  if (typeof v === 'number') return null;
  if (typeof v === 'boolean') return false;
  if (typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, blank(x)]));
  }
  return null;
}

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
