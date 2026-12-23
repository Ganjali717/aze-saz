import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { cms } from '../api';

// A document of the site builder: a page, the theme or a menu. One draft,
// saved by itself; publishing makes a version.
export interface SiteDoc {
  key: string;
  draft: unknown;
  live: unknown;
  rev: number;
  published: number | null;
  hasDraft: boolean;
  actorEmail: string;
  updatedAt: string;
}

export interface SiteVersion {
  n: number;
  note: string;
  actorEmail: string;
  publishedAt: string;
}

const SAVE_AFTER = 900;
export const siteKeys = { all: ['cms', 'site'] as const, doc: (key: string) => ['cms', 'site', key] as const };
export const sitePath = (key: string) => `/cms/site/${encodeURIComponent(key)}`;

export interface SiteDocState<T> {
  ready: boolean;
  loadError: Error | null;
  value: T;
  /** What visitors see now. */
  live: T;
  /** The server has something that is not published, or the screen has. */
  changed: boolean;
  saving: boolean;
  dirty: boolean;
  error: unknown;
  /** Somebody else saved meanwhile. */
  clash: boolean;
  busy: boolean;
  doc?: SiteDoc;
  versions: SiteVersion[];
  edit: (f: (v: T) => T) => void;
  publish: () => Promise<boolean>;
  restore: (n: number) => Promise<boolean>;
  /** Back to the built-in look. */
  reset: () => Promise<boolean>;
  drop: () => Promise<boolean>;
  reload: () => Promise<void>;
}

/** `clean` makes of the edited value what is sent: without empty fields. */
export function useSiteDoc<T>(key: string, builtin: T | undefined, clean: (v: T) => unknown = (v) => v): SiteDocState<T> {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: siteKeys.doc(key),
    queryFn: () => cms<{ doc: SiteDoc; versions: SiteVersion[] }>('GET', sitePath(key)),
    // An answer that comes while somebody types must not replace their words.
    staleTime: Infinity,
    gcTime: 0,
  });
  const doc = q.data?.doc;
  const [local, setLocal] = useState<T | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const rev = useRef<number | null>(null);
  const now = useRef<T | null>(null);
  const timer = useRef(0);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  const live = (doc?.live ?? builtin) as T;
  const value = (local ?? doc?.draft ?? live) as T;

  const docRev = doc?.rev ?? 0;
  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    queue.current = queue.current.then(async () => {
      const sent = now.current;
      if (sent === null) return true;
      setSaving(true);
      try {
        const r = await cms<{ rev: number }>('PUT', sitePath(key), { value: clean(sent), rev: rev.current ?? docRev });
        rev.current = r.rev;
        setError(null);
        if (now.current === sent) {
          now.current = null;
          setDirty(false);
        }
        return true;
      } catch (e) {
        setError(e);
        return false;
      } finally {
        setSaving(false);
      }
    });
    return queue.current;
  }, [key, clean, docRev]);
  const latest = useRef(save);
  useEffect(() => { latest.current = save; }, [save]);

  const edit = (f: (v: T) => T) => {
    const next = f(now.current ?? value);
    now.current = next;
    setLocal(next);
    setDirty(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void latest.current(), SAVE_AFTER);
  };

  // Leaving the screen saves what is typed.
  useEffect(() => () => { if (timer.current) void latest.current(); }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); };
  }, [dirty]);

  const reload = async () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    now.current = null;
    rev.current = null;
    await qc.invalidateQueries({ queryKey: siteKeys.all });
    setLocal(null);
    setDirty(false);
    setError(null);
  };
  const act = async (f: (rev: number) => Promise<unknown>) => {
    setBusy(true);
    try {
      await f(rev.current ?? doc?.rev ?? 0);
      await reload();
      await qc.invalidateQueries({ queryKey: ['site'] });
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const same = useMemo(() => JSON.stringify(clean(value)) === JSON.stringify(clean(live)), [value, live, clean]);
  return {
    ready: q.isSuccess && builtin !== undefined,
    loadError: q.error,
    value,
    live,
    changed: !same,
    saving,
    dirty,
    error,
    clash: error instanceof ApiError && error.status === 409,
    busy,
    doc,
    versions: q.data?.versions ?? [],
    edit,
    publish: async () => {
      if (!(await save())) return false;
      return act((r) => cms('POST', `${sitePath(key)}/publish`, { rev: r }));
    },
    restore: (n) => act((r) => cms('POST', `${sitePath(key)}/versions/${String(n)}/restore`, { rev: r })),
    reset: () => act((r) => cms('POST', `${sitePath(key)}/reset`, { rev: r })),
    drop: () => act(() => cms('DELETE', `${sitePath(key)}/draft`)),
    reload,
  };
}
