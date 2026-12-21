import type { AboutPage, GoyceSection } from '../../app/paths';

// URL segment → API page slug (GET /pages/{slug}). The URLs are short; the
// page slugs come from the editors' seed.
export const aboutPageSlug: Record<AboutPage, string> = {
  missiya: 'missiya',
  redaksiya: 'elmi-redaksiya',
  terefdaslar: 'terefdaslar',
  teqdim: 'material-teqdim-etmek',
  elaqe: 'elaqe',
  huquq: 'huquqi-melumatlar',
};

export const goycePageSlug: Partial<Record<GoyceSection, string>> = {
  umumi: 'goyce-umumi-melumat',
  muhit: 'goyce-medeni-muhit',
  meclisler: 'goyce-asiq-meclisleri',
};
