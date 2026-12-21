import type { Meta, Option } from '../../api/meta';

// TZ v2 §2: the global search covers these 7 categories. /meta also lists
// `media` and `ders`; they stay reachable on the search page (M2.6) but the
// header select shows the TZ set. Labels come from /meta.
export const headerCategoryValues = ['ashiq', 'hava', 'sheir', 'kitab', 'meqale', 'muhit', 'yer'] as const;

export function headerCategories(meta: Meta | undefined): Option[] {
  const byValue = new Map((meta?.searchCategories ?? []).map((c) => [c.value, c]));
  return headerCategoryValues.flatMap((v) => {
    const c = byValue.get(v);
    return c ? [c] : [];
  });
}
