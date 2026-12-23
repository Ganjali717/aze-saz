import type { Taxonomy } from '../../api/meta';

export const taxOptions = (terms: Taxonomy[] | undefined) => (terms ?? []).map((x) => ({ value: x.slug, label: x.label.az }));
