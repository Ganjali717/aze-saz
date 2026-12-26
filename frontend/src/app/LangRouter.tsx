import { useCallback, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory, type Navigator, type To } from 'react-router-dom';
import { isOffice, splitLang, inLang } from '../i18n/address';
import { chosenLang, rememberLang } from '../i18n/chosen';
import { I18nProvider } from '../i18n/I18nProvider';
import type { Lang } from '../i18n/translate';

/** The office has one address in every language. */
const outOfLang = (to: To): To => {
  const path = typeof to === 'string' ? to : (to.pathname ?? '');
  const { lang, rest } = splitLang(path.replace(/[?#].*$/, ''));
  if (lang === 'az' || !isOffice(rest)) return to;
  const cut = path.slice(lang.length + 1);
  return typeof to === 'string' ? cut : { ...to, pathname: cut };
};

/** BrowserRouter whose base is the language in the address: the pages and the
 * links know nothing of it, and another language is the same page at another
 * address, drawn in place. `onLang` runs whenever the language has changed. */
export function LangRouter({ children, onLang }: { children: ReactNode; onLang: (lang: Lang) => void }) {
  // The history BrowserRouter itself is made of; the public one cannot change
  // its base without a new start of the whole page.
  const [history] = useState(() => createBrowserHistory({ v5Compat: true }));
  const [state, setState] = useState({ action: history.action, location: history.location });
  const lang = chosenLang(state.location);

  useLayoutEffect(() => {
    let was = chosenLang(history.location);
    return history.listen((next) => {
      const now = chosenLang(next.location);
      if (now !== was) {
        was = now;
        onLang(now);
      }
      setState({ action: next.action, location: next.location });
    });
  }, [history, onLang]);

  const navigator = useMemo<Navigator>(
    () => ({
      createHref: (to) => history.createHref(outOfLang(to)),
      encodeLocation: (to) => history.encodeLocation(to),
      go: (n) => { history.go(n); },
      push: (to, s) => { history.push(outOfLang(to), s); },
      replace: (to, s) => { history.replace(outOfLang(to), s); },
    }),
    [history],
  );

  const change = useCallback(
    (to: Lang) => {
      rememberLang(to);
      const { pathname, search, hash } = history.location;
      history.replace({ pathname: inLang(to, splitLang(pathname).rest), search, hash }, history.location.state);
    },
    [history],
  );

  return (
    <I18nProvider initial={lang} onLang={change}>
      <Router basename={inLang(lang, '/')} location={state.location} navigationType={state.action} navigator={navigator}>
        {children}
      </Router>
    </I18nProvider>
  );
}
