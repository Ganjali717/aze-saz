import { useCallback } from 'react';
import { useI18n } from '../i18n/context';
import type { Lang } from '../i18n/translate';

const century = (n: string, lang: Lang) => {
  const R: Record<string, number> = { I: 1, V: 5, X: 10 };
  const v = Array.from(n).reduce((sum, c, i) => sum + ((R[c] ?? 0) < (R[n[i + 1] ?? ''] ?? 0) ? -(R[c] ?? 0) : (R[c] ?? 0)), 0);
  if (lang !== 'en') return n;
  const tail = v % 100 > 10 && v % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][v % 10] ?? 'th');
  return `${String(v)}${tail}`;
};

/** Values the records keep in Azerbaijani (a period, a group of tunes) in the
 * language of the site. An unknown value stays as it is written. */
export function term(value: string, lang: Lang): string {
  if (lang === 'az') return value;
  const p = /^([IVX]+)(?:\s*[–-]\s*([IVX]+))?\s+əsr(?:lər)?$/.exec(value);
  if (p?.[1]) {
    const range = [p[1], p[2]].filter((x) => x !== undefined).map((x) => century(x, lang)).join('–');
    return lang === 'ru' ? `${range} ${p[2] ? 'вв.' : 'в.'}` : `${range} ${p[2] ? 'centuries' : 'century'}`;
  }
  const g = /^Qrup ([IVX]+)$/.exec(value);
  if (g?.[1]) return `${lang === 'ru' ? 'Группа' : 'Group'} ${g[1]}`;
  if (value === 'aşıq təsnifi') return lang === 'ru' ? 'ашугский тасниф' : 'ashiq tasnif';
  return value;
}

/** term() of the current language; an empty value stays empty. */
export function useTerm() {
  const { lang } = useI18n();
  return useCallback((v: string | null | undefined) => (v ? term(v, lang) : ''), [lang]);
}
