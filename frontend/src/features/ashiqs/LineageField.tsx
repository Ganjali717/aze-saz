import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

const COL = 280; // px of a generation at 100 %

/** The field a large tree lies on: it scrolls, is dragged with the mouse by
 * its empty places and is made larger. */
export function LineageField({ cols, zoom, label, children }: { cols: number; zoom: number; label: string; children: ReactNode }) {
  const pan = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  const held = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const moved = useRef(false); // a drag is not a click on whom it ends

  // A scaled field keeps its old size for the scroll: the box around it tells the real one.
  useEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(() => { setSize(el.offsetHeight); });
    o.observe(el);
    return () => { o.disconnect(); };
  }, []);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.pointerType !== 'mouse' || e.button !== 0) return; // a finger scrolls by itself
    moved.current = false;
    held.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (!h) return;
    if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > 4) { moved.current = true; e.currentTarget.classList.add('held'); }
    e.currentTarget.scrollTo(h.left + h.x - e.clientX, h.top + h.y - e.clientY);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => { held.current = null; e.currentTarget.classList.remove('held'); };

  return (
    <div className="line-pan" ref={pan} role="region" aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onClickCapture={(e) => { if (moved.current) { moved.current = false; e.stopPropagation(); } }}>
      <div style={{ width: cols * COL * zoom, height: size ? size * zoom : undefined }}>
        <div ref={inner} style={{ width: cols * COL, transform: `scale(${String(zoom)})`, transformOrigin: '0 0' }}>{children}</div>
      </div>
    </div>
  );
}
