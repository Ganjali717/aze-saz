import type { Publication } from '../../api/types';

/** An APA reference from the fields that are known; «n.d.» is APA's own mark
 * for a year nobody knows. */
export const cite = (p: Pick<Publication, 'authors' | 'year' | 'title'>): string =>
  [p.authors.length > 0 ? `${p.authors.join(', ').replace(/\.$/, '')}.` : '', `(${p.year === null ? 'n.d.' : String(p.year)}).`, `${p.title}.`].filter(Boolean).join(' ');
