import { useEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router-dom';

// A new page opens at its top, and focus moves to the start of the page so a
// keyboard or screen-reader user starts there too (Ganjali 25.12). Going back
// (POP) keeps the browser's own position; a #hash link scrolls to its target.
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const nav = useNavigationType();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (nav === NavigationType.Pop) return;
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) {
        el.scrollIntoView();
        return;
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pathname, hash, nav]);
  return null;
}
