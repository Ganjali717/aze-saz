import { useCallback, useEffect, useState } from 'react';
import { useMediaQuery } from '../../lib/useMediaQuery';

type Width = 'wide' | 'tablet';
const KEY = (w: Width) => `cms-panel-${w}`;

// Storage may be closed (private windows, settings of the browser): then the
// choice holds till the page is left.
const read = (w: Width): boolean | null => {
  try {
    const v = localStorage.getItem(KEY(w));
    return v === null ? null : v === 'open';
  } catch {
    return null;
  }
};

/** The panel on the left: open or only icons. A choice is remembered for a
 * wide screen and for a tablet apart; without one a wide screen (1280 px and
 * more) has it open. */
export function usePanel(): [open: boolean, toggle: () => void] {
  const width: Width = useMediaQuery('(min-width: 1280px)') ? 'wide' : 'tablet';
  const [chosen, setChosen] = useState<Record<Width, boolean | null>>(() => ({ wide: read('wide'), tablet: read('tablet') }));
  const open = chosen[width] ?? width === 'wide';
  const toggle = useCallback(() => {
    setChosen((c) => ({ ...c, [width]: !open }));
    try {
      localStorage.setItem(KEY(width), open ? 'closed' : 'open');
    } catch {
      // Not remembered, but done.
    }
  }, [width, open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '\\' || e.code === 'Backslash')) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); };
  }, [toggle]);
  return [open, toggle];
}
