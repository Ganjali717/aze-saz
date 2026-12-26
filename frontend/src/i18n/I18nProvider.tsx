import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nContext, type I18nValue } from './context';
import { counted, isLoaded, loadLang, nameOf, translate, wordFor, type Lang } from './translate';

/** `onLang` runs when the visitor has chosen another language and its words
 * are here, before they are shown. */
export function I18nProvider({ children, initial = 'az', onLang }: { children: ReactNode; initial?: Lang; onLang?: (lang: Lang) => void }) {
  const [lang, show] = useState<Lang>(isLoaded(initial) ? initial : 'az');

  const setLang = useCallback(
    (l: Lang) => {
      loadLang(l).then(
        () => {
          onLang?.(l);
          show(l);
        },
        () => undefined, // offline: the page stays in its language
      );
    },
    [onLang],
  );

  // Another language came from outside (the address), or words that were not
  // loaded before the first render.
  useEffect(() => {
    let last = true;
    loadLang(initial).then(() => { if (last) show(initial); }, () => undefined);
    return () => { last = false; };
  }, [initial]);

  useEffect(() => {
    const before = document.documentElement.lang;
    document.documentElement.lang = lang;
    // The office inside the site gives the language back.
    return () => { document.documentElement.lang = before; };
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      setLang,
      t: (key) => translate(lang, key),
      tn: (n, key) => counted(lang, n, key),
      word: (n, key) => wordFor(lang, n, key),
      nameOf: (list, v) => nameOf(lang, list, v),
    }),
    [lang, setLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
