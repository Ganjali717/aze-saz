import type { Page } from '@playwright/test';

// The sample seed is small, and layouts break on real numbers. Every list in
// an answer of the public API is made `n` long, with names as long as the
// real ones. The answers stay the server's own in shape.
const LONG = ['Aşıq Ələsgər', 'Miskin Abdal', 'Aşıq Nəcəf Əlimərdan oğlu Göyçəli', 'Növrəs İman', 'Dəli Alı', 'Aşıq İslam Ələsgərov — Göyçə aşıq məktəbinin davamçısı', 'Zodlu Abdulla'];
const NAMES = ['displayName', 'title', 'name'] as const;
type Json = null | string | number | boolean | Json[] | { [k: string]: Json };
type Obj = Record<string, Json>;

const isObj = (x: Json | undefined): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

function copy(x: Obj, i: number): Obj {
  const out: Obj = { ...x };
  if (i > 0) for (const k of ['id', 'slug'] as const) if (typeof out[k] === 'string') out[k] = `${out[k]}-${String(i)}`;
  // The first keeps its own name: pages find it by that.
  if (i > 0) for (const k of NAMES) if (typeof out[k] === 'string') out[k] = LONG[i % LONG.length] ?? '';
  return out;
}

function grow(x: Json, n: number, depth: number): Json {
  if (Array.isArray(x)) {
    const rows = x.filter(isObj).filter((o) => typeof o.slug === 'string');
    const first = rows.at(0);
    if (!first || rows.length !== x.length) return x.map((y) => (isObj(y) ? grow(y, n, depth + 1) : y));
    return Array.from({ length: n }, (_, i) => copy(rows[i % rows.length] ?? first, i));
  }
  if (!isObj(x) || depth > 3) return x;
  return Object.fromEntries(
    // The places above a place, and the chips of a filter, are not a list to grow.
    Object.entries(x).map(([k, v]) => [k, ['chain', 'places', 'facets', 'taxonomies'].includes(k) ? v : k === 'total' && typeof v === 'number' ? n : k === 'nextCursor' ? null : grow(v, n, depth + 1)]),
  );
}

const KEEP = /\/api\/v1\/(meta|health|site|menus|nav|settings|cms|search)/;
/** At these places the sample villages stand on the map in a test. */
const AT: [number, number][] = [[40.1791, 45.8721], [40.1289, 45.7928], [40.3747, 45.1781], [40.4521, 45.4495], [40.5973, 45.355]];

export async function many(page: Page, n: number): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    if (route.request().method() !== 'GET' || KEEP.test(url)) return route.fallback();
    // The page may be gone before its last answer is.
    const res = await route.fetch().catch(() => null);
    if (!res) return;
    if (!(res.headers()['content-type'] || '').includes('json') || !res.ok()) return route.fulfill({ response: res });
    let body = (await res.json().catch(() => null)) as Json;
    if (body === null) return;
    if (url.includes('/places') && isObj(body)) {
      const items = Array.isArray(body.items) ? body.items.filter(isObj) : [body];
      items.filter((p) => p.level === 'kend').forEach((p, i) => { [p.lat, p.lon] = AT[i % AT.length] ?? [null, null]; });
    }
    // The list of places feeds the map by position: its rows stay.
    body = /\/places\?/.test(url) ? body : grow(body, n, 0);
    return route.fulfill({ response: res, json: body }).catch(() => undefined);
  });
}
