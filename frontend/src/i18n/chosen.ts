import { features } from '../config/features';
import type { Lang } from './translate';

const KEY = 'lang';
const known = (l: string | null): l is Lang => features.languages.includes(l as Lang);

/** The language of the visitor: from the link (?lang=ru), else the one chosen
 * here before, else Azerbaijani. The CMS is in Azerbaijani only. */
export function chosenLang(where: { pathname: string; search: string } = window.location): Lang {
  if (where.pathname.startsWith('/cms')) return 'az';
  const link = new URLSearchParams(where.search).get('lang');
  if (known(link)) {
    rememberLang(link);
    return link;
  }
  try {
    const kept = localStorage.getItem(KEY);
    return known(kept) ? kept : 'az';
  } catch {
    return 'az';
  }
}

export function rememberLang(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
}
