import { expect, test } from '@playwright/test';
import { shot } from './cmsRows';

// The heading of a section stands over it, never in a column of its own
// (Ganjali 25.12). It did when the visitor came from the home page, whose
// styles stay: so every page here is opened from there.
const pages = ['/ashiq/numune-asiq-1', '/hava/goyce-gulu', '/seir/qosma-numune-metn-1', '/yer/goyce', '/kitabxana/asiq-seneti-ve-musiqi-enenesi-numune', '/media/konsert-arxiv-numunesi-1', '/tedris/mizrab-texnikasi', '/ashiq-aletleri/saz'];

for (const width of [320, 390, 820, 1440, 1920]) {
  test(`headings ${String(width)}: over the section, and no badge is cut`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.locator('.anat')).toBeVisible();
    for (const path of pages) {
      await page.evaluate((to) => {
        window.history.pushState({}, '', to);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, path);
      await expect(page.locator('.part').first(), path).toBeVisible();
      await page.waitForLoadState('networkidle');
      const wrong = await page.evaluate(() => {
        const out: string[] = [];
        for (const part of document.querySelectorAll<HTMLElement>('.part')) {
          const head = part.querySelector('.part-head')?.getBoundingClientRect();
          const box = part.getBoundingClientRect();
          for (const x of Array.from(part.children).slice(1)) {
            const r = x.getBoundingClientRect();
            if (head && r.height > 0 && (r.top < head.bottom - 1 || r.left > box.left + 1)) out.push(`#${part.id} ${x.className}`);
          }
        }
        for (const b of document.querySelectorAll<HTMLElement>('main .badge')) {
          const r = b.getBoundingClientRect();
          if (r.width > 0 && (b.scrollWidth > b.clientWidth + 1 || r.right > document.documentElement.clientWidth || !b.title)) out.push(`badge ${b.textContent}`);
        }
        return out;
      });
      expect(wrong, path).toEqual([]);
      if (path === pages[0]) await shot(page, `s25-asiq-${String(width)}`, page.locator('body'));
    }
  });
}
