import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

export const SIZES = [25, 50, 100] as const;
export type PageSize = (typeof SIZES)[number];
const DEFAULT: PageSize = 50;

/** One page of an office list as the API answers it. */
export interface PageOf<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

const sizeOf = (raw: string | null): PageSize | undefined => SIZES.find((s) => String(s) === raw);

function kept(list: string): PageSize {
  try {
    return sizeOf(window.localStorage.getItem(`cms.size.${list}`)) ?? DEFAULT;
  } catch {
    return DEFAULT; // storage is closed (private window)
  }
}

function keep(list: string, size: PageSize): void {
  try {
    window.localStorage.setItem(`cms.size.${list}`, String(size));
  } catch {
    // Holds until the page is closed: the address has it.
  }
}

/** The numbers on the page buttons; null is «…». First, last and the
 * neighbours of the page are always there, and no «…» hides one number. */
export function pagesShown(page: number, pages: number): (number | null)[] {
  const show = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 4) for (const n of [2, 3, 4, 5]) show.add(n);
  if (page >= pages - 3) for (const n of [1, 2, 3, 4]) show.add(pages - n);
  const out: (number | null)[] = [];
  let last = 0;
  for (const n of [...show].filter((x) => x >= 1 && x <= pages).sort((a, b) => a - b)) {
    if (n === last + 2) out.push(last + 1);
    else if (n > last + 1) out.push(null);
    out.push(n);
    last = n;
  }
  return out;
}

/** A list whose filter and page live in the address, so Back, a reload and a
 * sent link show the same rows. `keys` are the names of the API's filters. */
export function useListUrl<K extends string>(list: string, keys: readonly K[]) {
  const [params, setParams] = useSearchParams();
  // The address as of now, not of the last render: text typed a moment ago
  // must not undo a filter chosen since.
  const now = useRef(params);
  useEffect(() => { now.current = params; }, [params]);
  const size = sizeOf(params.get('size')) ?? kept(list);
  const asked = Number(params.get('page') ?? '1');
  const page = Number.isInteger(asked) && asked >= 1 && asked <= 100_000 ? asked : 1;
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? ''])) as Record<K, string>;

  const go = useCallback(
    (next: URLSearchParams, replace: boolean) => {
      now.current = next;
      setParams(next, { replace });
    },
    [setParams],
  );
  /** Another filter starts at the first page. */
  const set = (change: Partial<Record<K, string>>) => {
    const next = new URLSearchParams(now.current);
    for (const [k, v] of Object.entries(change) as [K, string][]) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete('page');
    go(next, true);
  };
  const setPage = (n: number, replace = false) => {
    const next = new URLSearchParams(now.current);
    if (n > 1) {
      next.set('page', String(n));
      // The page means nothing without its size: a sent link has both.
      next.set('size', String(size));
    } else next.delete('page');
    go(next, replace);
  };
  const setSize = (n: PageSize) => {
    keep(list, n);
    const next = new URLSearchParams(now.current);
    next.set('size', String(n));
    next.delete('page');
    go(next, true);
  };
  /** Puts a whole saved filter in place of this one. */
  const open = (query: string) => { go(new URLSearchParams(query), false); };
  const filter = new URLSearchParams(keys.flatMap((k) => (values[k] ? [[k, values[k]]] : []))).toString();
  return { values, set, open, page, size, setPage, setSize, filter, query: `page=${String(page)}&pageSize=${String(size)}${filter && `&${filter}`}` };
}

/** A search box whose text goes to the address after a pause. When the
 * address changes by itself (Back, a reset), the box follows it. */
export function useSearchBox(value: string, send: (text: string) => void) {
  const [box, setBox] = useState({ text: value, seen: value, sent: value });
  if (box.seen !== value) setBox({ text: value === box.sent ? box.text : value, seen: value, sent: value });
  const typing = useRef(0);
  const latest = useRef(send);
  useEffect(() => { latest.current = send; });
  useEffect(() => () => { window.clearTimeout(typing.current); }, []);
  return {
    text: box.text,
    type: (text: string) => {
      setBox((b) => ({ ...b, text }));
      window.clearTimeout(typing.current);
      typing.current = window.setTimeout(() => {
        setBox((b) => ({ ...b, sent: text.trim() }));
        latest.current(text.trim());
      }, 250);
    },
    drop: () => { window.clearTimeout(typing.current); },
  };
}
