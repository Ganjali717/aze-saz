import { startTransition, useEffect, useState } from 'react';

/** The first items at once, the rest right after as work that waits for the
 * visitor (a transition): a list of hundreds does not hold the page. */
export function useGradually<T>(items: T[], first = 12): T[] {
  const [all, setAll] = useState(false);
  useEffect(() => {
    startTransition(() => { setAll(true); });
  }, []);
  return all ? items : items.slice(0, first);
}
