import { useCallback, useEffect, useState, type RefObject } from 'react';

const OVERSCAN = 8;

/** Which rows of a long table are near the window. All rows are `height`
 * pixels high; the rest of the table is two empty rows (`before`, `after`),
 * so a list of thousands keeps a small page. */
export function useWindowRows(body: RefObject<HTMLTableSectionElement | null>, count: number, height: number) {
  const [range, setRange] = useState({ from: 0, to: 30 });
  const measure = useCallback(() => {
    const top = body.current?.getBoundingClientRect().top ?? 0;
    const from = Math.max(0, Math.floor(-top / height) - OVERSCAN);
    const to = Math.ceil((window.innerHeight - top) / height) + OVERSCAN;
    setRange((r) => (r.from === from && r.to === to ? r : { from, to: Math.max(to, from) }));
  }, [body, height]);
  useEffect(() => {
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    later();
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', later);
      window.removeEventListener('resize', later);
    };
  }, [measure, count]);
  const from = Math.min(range.from, Math.max(0, count - 1));
  const to = Math.min(range.to, count);
  return { from, to, before: from * height, after: (count - to) * height };
}
