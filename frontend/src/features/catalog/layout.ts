// Filters open beside the list on desktop, collapsed above it on narrow
// screens (where opening facets would push the results down: CLS).
export function filtersOpenByDefault(): boolean {
  return typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 861px)').matches;
}
