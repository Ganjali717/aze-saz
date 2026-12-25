import { useCallback, useEffect, useState, type RefObject } from 'react';

/** The whole screen for one element: by the browser, and where it cannot (the
 * iPhone), as a layer over the page. Escape leaves both; the focus stays
 * inside the layer and comes back to the button. */
export function useFull(box: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState<false | 'screen' | 'layer'>(false);

  const leave = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    setFull(false);
    // The button that opened it is there again only now.
    window.setTimeout(() => { box.current?.querySelector<HTMLElement>('[data-full]')?.focus(); }, 0);
  }, [box]);
  const enter = async () => {
    const el = box.current;
    if (!el) return;
    try {
      if (!document.fullscreenEnabled) throw new Error('no full screen');
      await el.requestFullscreen({ navigationUI: 'hide' });
      setFull('screen');
    } catch {
      setFull('layer');
    }
  };
  useEffect(() => {
    if (!full) return;
    const onChange = () => { if (full === 'screen' && !document.fullscreenElement) leave(); };
    const onKey = (e: KeyboardEvent) => {
      if (full !== 'layer') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        leave();
      } else if (e.key === 'Tab') {
        const all = [...(box.current?.querySelectorAll<HTMLElement>('button:enabled, a[href], input, [tabindex="0"]') ?? [])].filter((x) => x.tabIndex >= 0 && x.offsetParent !== null);
        const [first, last] = [all[0], all.at(-1)];
        const at = document.activeElement;
        if (e.shiftKey ? at === first : at === last) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        } else if (!box.current?.contains(at)) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('keydown', onKey);
    const was = document.documentElement.style.overflow;
    if (full === 'layer') document.documentElement.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = was;
    };
  }, [full, box, leave]);
  return { full, enter, leave };
}
