import { expect, test } from '@playwright/test';

// Audit A-002: scrolling a catalog from top to bottom must not move what is
// already on screen, and the page height must not jump when the
// content-visibility cards below render.
for (const width of [375, 1024, 1440]) {
  for (const path of ['/seirler', '/ashiqlar', '/havalar']) {
    test(`no shift of visible cards while scrolling ${path} at ${String(width)}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      // Fonts change card heights: measure only once they are in.
      await page.evaluate(() => document.fonts.ready);
      const before = await page.evaluate(() => document.documentElement.scrollHeight);
      const worst = await page.evaluate(async () => {
        const cards = () => [...document.querySelectorAll<HTMLElement>('.catalog .grid > *, .passports > *')];
        const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        let max = 0;
        for (let y = 0; y < document.documentElement.scrollHeight; y += 200) {
          window.scrollTo(0, y);
          await frame();
          // Cards on screen now: their page position must not change in the
          // next frames, when cards further down render.
          const seen = cards().filter((c) => {
            const r = c.getBoundingClientRect();
            return r.bottom > 0 && r.top < innerHeight;
          }).map((c) => [c, c.getBoundingClientRect().top + scrollY] as const);
          await frame();
          await frame();
          for (const [c, top] of seen) max = Math.max(max, Math.abs(c.getBoundingClientRect().top + scrollY - top));
        }
        return max;
      });
      expect(worst).toBe(0);
      // The placeholder height must match the real cards: the page may not
      // grow or shrink by more than 5 % once every card has rendered (with
      // 280 px it jumped by ~18 % at 1024 px, A-002).
      const after = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(Math.abs(after - before) / before).toBeLessThanOrEqual(0.05);
    });
  }
}
