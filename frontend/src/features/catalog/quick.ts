import type { FacetValue } from '../../api/types';
import type { Quick } from './CatalogShell';

const MAX = 6;

/** The fullest values of a filter as pills; the chosen one is always there. */
export function quickOf(key: string, values: FacetValue[] | undefined, label: (v: string) => string, chosen?: string, max = MAX): Quick[] {
  const top = [...(values ?? [])].filter((v) => v.count > 0).sort((a, b) => b.count - a.count).slice(0, max).map((v) => v.value);
  if (chosen && !top.includes(chosen)) top.push(chosen);
  return top.map((value) => ({ key, value, label: label(value) }));
}
