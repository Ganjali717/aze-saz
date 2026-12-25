// Thin fetch wrapper for the portal API (ARCHITECTURE §6).

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** bad_origin: the address the portal must be opened at. */
    readonly baseUrl?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; baseUrl?: string };
}

let lang = 'az';

/** The language the records are asked for; the CMS always edits the
 * Azerbaijani original. */
export function setApiLang(l: string): void {
  lang = l;
}

const inLang = (path: string) =>
  lang === 'az' || path.startsWith('/cms') || window.location.pathname.startsWith('/cms') ? path : `${path}${path.includes('?') ? '&' : '?'}lang=${lang}`;

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/v1${inLang(path)}`, { headers: { Accept: 'application/json' }, signal });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as ErrorEnvelope;
    throw new ApiError(res.status, body.error?.code ?? 'unknown', body.error?.message ?? res.statusText);
  }
  if (res.status === 204) return null as T; // nothing written yet: only a text page says so
  return (await res.json()) as T;
}

// apiGetAll follows nextCursor until a list is complete. For small
// reference lists only (places: ~140 records); `path` carries no cursor.
export async function apiGetAll<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  const sep = path.includes('?') ? '&' : '?';
  for (let page = 0; page < 50; page++) {
    const next: string = cursor ? `${path}${sep}cursor=${encodeURIComponent(cursor)}` : path;
    const res: { items: T[]; nextCursor: string | null } = await apiGet(next, signal);
    items.push(...res.items);
    cursor = res.nextCursor;
    if (!cursor) break;
  }
  return items;
}
