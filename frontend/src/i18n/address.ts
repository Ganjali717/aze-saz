import { languages, type Lang } from './translate';

// Azerbaijani pages have no prefix, the others «/en/…» and «/ru/…» (QA #230).
// The server splits the address in the same way (backend/internal/web/lang.go).

export function splitLang(path: string): { lang: Lang; rest: string } {
  const m = /^\/([a-z]{2})(?=\/|$)/.exec(path);
  const lang = m?.[1] as Lang | undefined;
  if (!m || !lang || lang === 'az' || !languages.includes(lang)) return { lang: 'az', rest: path };
  return { lang, rest: path.slice(m[0].length) || '/' };
}

export function inLang(lang: Lang, path: string): string {
  if (lang === 'az') return path;
  return path === '/' ? `/${lang}` : `/${lang}${path}`;
}

export const isOffice = (path: string) => path === '/cms' || path.startsWith('/cms/');
