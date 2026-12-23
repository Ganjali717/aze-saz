// The filter of the materials list lives in the address, so a view can be
// saved, shared and opened again. The names equal the API's.
export const LIST_KEYS = ['kind', 'workflow', 'assignee', 'source', 'tag', 'q', 'sort'] as const;
export type ListKey = (typeof LIST_KEYS)[number];
export type ListFilter = Record<ListKey, string>;

export function readFilter(p: URLSearchParams): ListFilter {
  return Object.fromEntries(LIST_KEYS.map((k) => [k, p.get(k) ?? ''])) as ListFilter;
}

/** The filter as a query string, in one order and without empty values. */
export function filterQuery(f: ListFilter): string {
  const s = new URLSearchParams();
  for (const k of LIST_KEYS) if (f[k]) s.set(k, f[k]);
  return s.toString();
}

/** Something other than the type tab and the order is set. */
export const isFiltered = (f: ListFilter) => LIST_KEYS.some((k) => k !== 'kind' && k !== 'sort' && f[k] !== '');
