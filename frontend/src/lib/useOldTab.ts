import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** The parts of a detail page used to be tabs (?tab=not). Such links, and
 * links with #not, still lead to the part, once it is drawn. */
export function useOldTab(ready: boolean): void {
  const { search, hash } = useLocation();
  const id = new URLSearchParams(search).get('tab') ?? hash.slice(1);
  useEffect(() => {
    if (ready && /^[a-z]+$/.test(id)) document.getElementById(id)?.scrollIntoView();
  }, [ready, id]);
}
