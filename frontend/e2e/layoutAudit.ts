import type { Page } from '@playwright/test';

/** The layout standard of the site (docs/design/README.md, EM 24.12),
 * measured on the page as it stands now. Returns what breaks it. */
export async function layoutAudit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out = new Set<string>();
    const W = window.innerWidth;
    const main = document.querySelector('main') ?? document.body;
    const name = (e: Element) => {
      const c = (x: Element) => x.tagName.toLowerCase() + (typeof x.className === 'string' && x.className ? `.${x.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '');
      return e.parentElement ? `${c(e.parentElement)} > ${c(e)}` : c(e);
    };
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('[aria-hidden="true"], .sr-only, .skip');
    };
    const own = (e: Element) => [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => String(n.textContent).trim()).join(' ').trim();

    if (document.documentElement.scrollWidth > W) {
      const wide = [...main.querySelectorAll('*')].filter((e) => seen(e) && e.getBoundingClientRect().right > W + 1).pop();
      out.add(`overflow ${String(document.documentElement.scrollWidth - W)}px: ${wide ? name(wide) : ''}`);
    }

    // The title of a section has room, whatever stands beside it.
    for (const h of main.querySelectorAll('h2')) {
      if (!seen(h) || h.closest('article, li, a, .side-card')) continue;
      const r = h.parentElement?.getBoundingClientRect();
      if (r && r.width < 240) out.add(`h2 squeezed to ${String(Math.round(r.width))}px: ${name(h)}`);
    }

    // Cards: side by side where there is room, and none stretched.
    for (const g of main.querySelectorAll('.grid, .people, .cms-grid')) {
      const kids = [...g.children].filter(seen).map((k) => k.getBoundingClientRect());
      const a = kids.at(0);
      if (!a) continue;
      const cols = new Set(kids.map((k) => Math.round(k.left))).size;
      const room = g.getBoundingClientRect().width;
      if (W >= 1024 && kids.length > 2 && cols < 2) out.add(`one column on a desktop: ${name(g)}`);
      if (cols > 4) out.add(`${String(cols)} columns: ${name(g)}`);
      if (W >= 1024 && a.width > 520 && kids.length < 3) out.add(`stretched card ${String(Math.round(a.width))}px of ${String(Math.round(room))}: ${name(g)}`);
    }

    // A frame with nothing in it.
    for (const e of main.querySelectorAll('div, figure, section, span, article')) {
      const r = e.getBoundingClientRect();
      if (r.width < 160 || r.height < 90 || !seen(e)) continue;
      const s = getComputedStyle(e);
      const framed = s.borderTopWidth !== '0px' || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== getComputedStyle(document.body).backgroundColor);
      if (framed && !e.textContent.trim() && !e.querySelector('img, svg, canvas, video, iframe, input') && s.backgroundImage === 'none') out.add(`empty box: ${name(e)}`);
    }

    // Text: nothing under 13 px; what is read (a sentence or more) at least
    // 18 px, 17 on a phone, with air between the lines and lines not too long.
    const least = W < 768 ? 17 : 18;
    for (const e of document.body.querySelectorAll('*')) {
      const text = own(e);
      if (!text || !seen(e) || e.closest('.goyce-map-by')) continue;
      const s = getComputedStyle(e);
      const size = parseFloat(s.fontSize);
      if (size < 13) out.add(`text ${String(size)}px: ${name(e)}`);
      if (e.closest('footer, header, .side-card') || !e.matches('p, li, dd, blockquote')) continue;
      if (e.textContent.trim().length < 90) continue;
      if (size < least) out.add(`body text ${String(size)}px: ${name(e)}`);
      if (parseFloat(s.lineHeight) / size < 1.59) out.add(`line height ${(parseFloat(s.lineHeight) / size).toFixed(2)}: ${name(e)}`);
      const lines = e.getBoundingClientRect().height / parseFloat(s.lineHeight);
      if (lines > 1.9 && e.textContent.trim().length / lines > 82) out.add(`line of ${String(Math.round(e.textContent.trim().length / lines))} characters: ${name(e)}`);
    }

    // Targets of 44 px. A link inside a sentence is as high as its line.
    for (const e of document.body.querySelectorAll('a[href], button, select, input:not([type="hidden"]), summary')) {
      if (!seen(e) || e.closest('.goyce-map li, .goyce-map-by')) continue;
      const parent = e.parentElement;
      if (e.tagName === 'A' && parent && own(parent).length > 3) continue;
      const after = getComputedStyle(e, '::after');
      const cover = after.position === 'absolute' && after.content !== 'none' ? (e.closest('article, li, .card') ?? e) : e;
      const label = e.matches('input[type="checkbox"], input[type="radio"]') ? e.closest('label') : null;
      const boxes = [cover, ...(label ? [label] : [])].map((x) => x.getBoundingClientRect());
      const r = boxes[0] ?? e.getBoundingClientRect();
      if (!boxes.some((x) => x.height >= 43.5 && x.width >= 43.5)) out.add(`target ${String(Math.round(r.width))}×${String(Math.round(r.height))}: ${name(e)}`);
    }

    // A round mark stays round beside a long name.
    for (const e of main.querySelectorAll('.mini-glyph')) {
      const r = e.getBoundingClientRect();
      if (Math.abs(r.width - r.height) > 1) out.add(`squeezed ${String(Math.round(r.width))}×${String(Math.round(r.height))}: ${name(e)}`);
    }

    // A label and its value stand on one line.
    const firstLine = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()].filter((x) => x.width > 1 && x.height < 40).sort((a, b) => a.top - b.top).at(0); };
    for (const dt of main.querySelectorAll('.kv dt')) {
      const dd = dt.nextElementSibling;
      const [a, b] = [firstLine(dt), dd ? firstLine(dd) : undefined];
      if (!a || !b || !dd || Math.abs(dt.getBoundingClientRect().left - dd.getBoundingClientRect().left) < 2) continue;
      if (Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) > 5) out.add(`label ${String(Math.round(b.top - a.top))}px off its value: ${name(dt)}`);
    }

    // The way back reads as one line: its steps stand at one height.
    const steps = [...document.querySelectorAll('.crumbs li > *')].map((e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
    steps.forEach((y, i) => {
      const gap = Math.abs(y - (steps[i - 1] ?? y));
      if (gap > 2 && gap < 24) out.add(`breadcrumb ${String(i + 1)} is ${String(Math.round(gap))}px off its line`);
    });
    return [...out];
  });
}
