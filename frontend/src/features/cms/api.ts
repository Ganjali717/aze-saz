// CMS API client (docs/em/M3-plan.md §3). The session lives in an HttpOnly
// cookie; every mutating request carries the CSRF token from /cms/session.
import { ApiError } from '../../api/client';

export type Role = 'super_admin' | 'science_editor' | 'content_editor' | 'media_archivist';
export type Workflow = 'draft' | 'in_edit' | 'in_review' | 'approved' | 'published' | 'archived';

export interface Principal {
  id: string;
  email: string;
  role: Role;
  csrfToken: string;
}

export interface Readiness {
  /** Percent of the wanted fields, and the names of the empty ones: the
   * required ones block publishing. */
  filled: number;
  missingRequired: string[];
  missingRecommended: string[];
}

export interface ItemSummary extends Readiness {
  kind: string;
  id: string;
  slug: string;
  title: string;
  workflow: Workflow;
  sourceStatus: string;
  rights: string;
  isSample: boolean;
  updatedAt: string;
  assignee: Person | null;
  tags: string[];
  detail: { author?: string; genre?: string; level?: string; mediaKind?: string; durationSec?: number; youtube?: boolean; fileError?: string };
}

export interface Person {
  id: string;
  email: string;
  role?: Role;
  name?: string;
  avatar?: boolean;
}

export interface EditorsInfo {
  editors: Person[];
  tags: string[];
}

export interface Editorial {
  sourceStatus: string;
  rights: string;
  editorNote: string | null;
  sourceIds: string[];
  isSample: boolean;
  /** Dates marked «naməlum»; absent when none. */
  unknown?: string[];
}

export interface Relation {
  id: string;
  type: string;
  from: { kind: string; id: string };
  to: { kind: string; id: string };
  sourceId: string | null;
  status: string;
  note: string | null;
}

export interface ItemDoc {
  kind: string;
  id: string;
  workflow: Workflow;
  updatedAt: string;
  /** The number of this state; a save sends the one it started from. */
  rev?: number;
  editorial: Editorial;
  fields: Record<string, unknown>;
  relations: Relation[];
  nextStates: Workflow[] | null;
  readiness?: Readiness;
  seo?: Seo | null;
  work?: { assignee: Person | null; tags: string[] } | null;
}

export interface Seo {
  title: string | null;
  description: string | null;
  ogImage: string | null;
  noindex: boolean;
}

/** A comment of an editor on an item. */
export interface Note {
  id: string;
  parentId: string | null;
  authorId: string;
  authorEmail: string;
  field: string;
  quote: string;
  body: string;
  resolvedAt: string | null;
  createdAt: string;
  kind?: string;
  itemId?: string;
}

export interface ItemTeam {
  comments: Note[];
  /** The other editors who have the item open now. */
  here: string[];
  plan: { at: string; email: string } | null;
}

export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  entityKind?: string;
  entityId?: string;
  diff?: Record<string, unknown>;
}

export interface Submission {
  id: string;
  form: 'material' | 'contact';
  name: string;
  email: string;
  subject: string;
  materialType: string;
  message: string;
  status: string;
  createdAt: string;
  files: { mediaId: string; name: string; kind: string; status: string; scan: string }[];
  draftKind?: string;
  draftId?: string;
}

export interface UserInfo {
  id: string;
  email: string;
  name?: string;
  avatar?: boolean;
  role: Role;
  active: boolean;
  lockedUntil?: string;
  createdAt: string;
  lastLoginAt?: string;
  // Local test user (api dev users, development only).
  isDemo?: boolean;
  /** Two-factor is set up at the next sign-in. */
  totpPending?: boolean;
  /** The last letter was not taken: the address is not confirmed at Cloudflare. */
  mailUnverified?: boolean;
}

export interface Featured {
  ashiqIds: string[];
  havaIds: string[];
  havaOfWeek: { havaId: string; from: string | null; to: string | null } | null;
}

/** «Həftənin aşığı»: this week and the next ones. */
export interface AshiqWeekPlan {
  weeks: { week: string; ashiqId: string; pinned: boolean; name: string }[];
  ready: number;
  waiting: number;
  excluded: string[];
}

let csrf = '';
export function setCsrf(token: string) {
  csrf = token;
}
export function csrfToken() {
  return csrf;
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; baseUrl?: string };
}

// Browsers finish a request marked keepalive after the page is gone, up to
// 64 KB in flight.
const KEEPALIVE_MAX = 60_000;

export async function cms<T>(method: string, path: string, body?: unknown, opts: { keepalive?: boolean } = {}): Promise<T> {
  // A picture goes as it is, everything else as JSON.
  const file = body instanceof Blob ? body : undefined;
  const text = body === undefined || file ? undefined : JSON.stringify(body);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = file?.type ?? 'application/json';
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
  const res = await fetch(`/api/v1${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: file ?? text,
    keepalive: opts.keepalive === true && new Blob([text ?? '']).size < KEEPALIVE_MAX,
  });
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    const e = (await res.json().catch(() => ({}))) as ErrorEnvelope;
    throw new ApiError(res.status, e.error?.code ?? 'unknown', e.error?.message ?? res.statusText, e.error?.baseUrl);
  }
  return (await res.json()) as T;
}

export const cmsKeys = {
  session: ['cms', 'session'] as const,
  items: (q: Record<string, string>) => ['cms', 'items', q] as const,
  views: ['cms', 'views'] as const,
  editors: ['cms', 'editors'] as const,
  search: (q: string) => ['cms', 'items', 'search', q] as const,
  item: (kind: string, id: string) => ['cms', 'item', kind, id] as const,
  audit: (kind: string, id: string) => ['cms', 'audit', kind, id] as const,
  users: ['cms', 'users'] as const,
  submissions: (form: string, status: string) => ['cms', 'submissions', form, status] as const,
  featured: ['cms', 'featured'] as const,
  ashiqWeek: ['cms', 'ashiq-week'] as const,
  versions: (kind: string, id: string) => ['cms', 'versions', kind, id] as const,
  version: (kind: string, id: string, n: number) => ['cms', 'versions', kind, id, n] as const,
  uploads: ['cms', 'uploads'] as const,
  team: (kind: string, id: string) => ['cms', 'team', kind, id] as const,
  mentions: ['cms', 'mentions'] as const,
  library: ['cms', 'library'] as const,
  translations: (kind: string, id: string) => ['cms', 'translations', kind, id] as const,
  translationList: ['cms', 'translations', 'list'] as const,
  trash: ['cms', 'trash'] as const,
  redirects: ['cms', 'redirects'] as const,
  siteSettings: ['cms', 'settings', 'site'] as const,
  dashboard: ['cms', 'dashboard'] as const,
  board: (filter: string) => ['cms', 'board', filter] as const,
  doc: (key: string) => ['cms', 'settings', key] as const,
  sitemap: ['cms', 'sitemap'] as const,
};
