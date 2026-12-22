import { expect, test } from '@playwright/test';
import { routes } from './routes';

// Design audit (EM 22.12, D-002): the page content never sticks to the dark
// page head, and sticky side panels never slide under the sticky header.
const MIN_GAP = 16; // px between the page head and the first content block

for (const width of [1440, 1024, 375]) {
  test.describe(`rhythm ${String(width)}`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const r of routes) {
      test(r.name, async ({ page }) => {
        await page.goto(r.path);
        await page.locator('.page-loading').first().waitFor({ state: 'detached', timeout: 15_000 }).catch(() => undefined);
        await page.waitForLoadState('networkidle');
        const gap = await page.evaluate(() => {
          const head = document.querySelector('.phead');
          if (!head) return null;
          const bottom = head.getBoundingClientRect().bottom;
          // The first visible box after the head that draws something:
          // a bordered or filled panel, or text.
          let best: { gap: number; what: string } | null = null;
          for (const el of Array.from(document.querySelectorAll<HTMLElement>('main *'))) {
            if (head.contains(el) || el.contains(head)) continue;
            const rect = el.getBoundingClientRect();
            if (rect.height < 4 || rect.width < 4 || rect.top < bottom - 1) continue;
            const cs = getComputedStyle(el);
            const drawn = cs.borderTopWidth !== '0px' || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') ||
              Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
            if (!drawn) continue;
            // Inside a block that overlaps the head on purpose (the catalog
            // toolbar of the prototype, margin-top -28px): not "sticking".
            let overlapping = false;
            for (let p = el.parentElement; p && !p.contains(head); p = p.parentElement) {
              if (p.getBoundingClientRect().top < bottom - 1) overlapping = true;
            }
            if (overlapping) continue;
            const g = rect.top - bottom;
            if (!best || g < best.gap) best = { gap: g, what: `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 80) };
          }
          return best;
        });
        if (gap) expect(gap.gap, `${r.path}: ${gap.what} is ${String(Math.round(gap.gap))}px below the page head`).toBeGreaterThanOrEqual(MIN_GAP);

        // Sticky panels stop below the sticky header: their `top` must
        // clear the header's real height (the topbar scrolls away, the
        // header stays).
        if (width >= 960) {
          const res = await page.evaluate(() => {
            const hdr = document.querySelector<HTMLElement>('.site-header');
            const h = hdr ? hdr.getBoundingClientRect().height : 0;
            return Array.from(document.querySelectorAll<HTMLElement>('.side, .prof-side'))
              .filter((s) => getComputedStyle(s).position === 'sticky')
              .map((s) => ({ top: parseFloat(getComputedStyle(s).top), h }));
          });
          for (const s of res) expect(s.top, `${r.path}: sticky top ${String(s.top)} vs header ${String(s.h)}`).toBeGreaterThanOrEqual(s.h + 8);
        }
      });
    }
  });
}
