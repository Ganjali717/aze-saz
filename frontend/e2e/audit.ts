import type { Page } from '@playwright/test';

export interface LayoutReport {
  overflowX: number;
  outside: string[];
  overlaps: string[];
  small: string[];
  spill: string[];
}

// Runs in the page: horizontal overflow, elements outside the viewport,
// overlapping tap targets and (when minTarget) targets under 44×44 px.
// Content inside a horizontal scroller (overflow-x: auto/scroll/hidden) is
// allowed past the edge; inline text links are exempt from the size rule
// (WCAG 2.5.8 inline exception).
export function audit(page: Page, minTarget: boolean): Promise<LayoutReport> {
  return page.evaluate((min) => {
    // Blocks with content-visibility: auto are not laid out until they near
    // the viewport, and their boxes read as placeholders. Measure the layout
    // a reader scrolling the page gets: every block rendered.
    const all = document.createElement('style');
    all.textContent = '* { content-visibility: visible !important; }';
    document.head.append(all);
    const W = document.documentElement.clientWidth;
    const desc = (el: Element) => {
      const t = el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30);
      const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '';
      return `${el.tagName.toLowerCase()}${cls}${t ? ` «${t}»` : ''}`;
    };
    const shown = (el: Element) => {
      const closed = el.closest('details:not([open])');
      if (closed && !el.closest('summary') && el !== closed) return false;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const scrolled = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true;
      }
      return false;
    };
    const skip = (el: Element) => el.closest('.sr-only, [hidden], [inert], [aria-hidden="true"], .skip-link') !== null;

    const outside: string[] = [];
    for (const el of document.querySelectorAll('body *')) {
      if (skip(el) || !shown(el) || el instanceof SVGElement) continue;
      const r = el.getBoundingClientRect();
      if ((r.right > W + 1 || r.left < -1) && !scrolled(el)) outside.push(desc(el));
    }

    const targets = [...document.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"]')]
      .filter((el) => shown(el) && !skip(el));
    const overlaps: string[] = [];
    // A wrapped inline link is several line boxes, not one bounding box.
    const rects = targets.map((el) => [...el.getClientRects()]);
    for (let i = 0; i < targets.length; i++) {
      for (let j = i + 1; j < targets.length; j++) {
        const a = targets[i];
        const b = targets[j];
        // The bar at the bottom of a phone lies over the page at every scroll
        // position: what is under it now is scrolled out from under it.
        if ((a.closest('.tabbar') === null) !== (b.closest('.tabbar') === null)) continue;
        if (a.contains(b) || b.contains(a) || (a.tagName === 'LABEL' && a.contains(b))) continue;
        const hit = rects[i].some((ra) =>
          rects[j].some((rb) => {
            const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
            const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
            return w > 2 && h > 2;
          }),
        );
        if (hit) overlaps.push(`${desc(a)} × ${desc(b)}`);
      }
    }

    const small: string[] = [];
    if (min) {
      for (const el of targets) {
        if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
        const r = el.getBoundingClientRect();
        if (r.width < 43.5 || r.height < 43.5) small.push(`${desc(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
    // Labels that do not fit their control and spill over its neighbours
    // (a squeezed tab or chip whose text is wider than its box).
    const spill: string[] = [];
    for (const el of targets) {
      const s = getComputedStyle(el);
      if (s.display === 'inline' || s.overflowX !== 'visible') continue;
      if (el.scrollWidth > el.clientWidth + 2) spill.push(`${desc(el)} ${String(el.scrollWidth)}>${String(el.clientWidth)}`);
    }
    return { overflowX: document.documentElement.scrollWidth - W, outside, overlaps, small, spill };
  }, minTarget);
}
