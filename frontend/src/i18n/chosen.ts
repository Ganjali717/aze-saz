import { features } from '../config/features';
import { inLang, isOffice, splitLang } from './address';
import type { Lang } from './translate';

const KEY = 'lang';
const known = (l: string | null): l is Lang => features.languages.includes(l as Lang);

/** The language of a page is in its address; the CMS is in Azerbaijani only. */
export function chosenLang(where: { pathname: string } = window.location): Lang {
  const { lang, rest } = splitLang(where.pathname);
  return isOffice(rest) ? 'az' : lang;
}

export function rememberLang(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // Private mode: the choice lives in the address only.
  }
}

function kept(): Lang | null {
  try {
    const l = localStorage.getItem(KEY);
    return known(l) ? l : null;
  } catch {
    return null;
  }
}

/** Where the page opened at `where` belongs, or null when it is there. The
 * server has sent the old links («?lang=ru») on already; this is for a page
 * served by anything else. A visitor who comes to the bare address of the
 * site gets the language chosen last time. */
export function rightAddress(where: { pathname: string; search: string; hash: string } = window.location): string | null {
  const { lang, rest } = splitLang(where.pathname);
  if (isOffice(rest)) return lang === 'az' ? null : rest + where.search + where.hash;
  const query = new URLSearchParams(where.search);
  const link = query.get('lang');
  if (known(link)) {
    query.delete('lang');
    const left = query.toString();
    return inLang(link, rest) + (left ? `?${left}` : '') + where.hash;
  }
  const before = where.pathname === '/' ? kept() : null;
  return before && before !== 'az' ? inLang(before, '/') + where.search + where.hash : null;
}
