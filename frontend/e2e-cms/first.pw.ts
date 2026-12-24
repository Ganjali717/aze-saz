import { expect, test } from '@playwright/test';

// The server draws the top of a page before the scripts have come; the page
// then puts its own in the same place, so nothing moves (firstPaint.ts).
for (const width of [390, 1440]) {
  test(`the first paint is where the page will be, ${String(width)}`, async ({ browser }) => {
    const at = async (path: string, scripts: boolean) => {
      const c = await browser.newContext({ viewport: { width, height: 900 }, javaScriptEnabled: scripts });
      const page = await c.newPage();
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      if (scripts) await expect(page.locator('#first')).toHaveCount(0);
      const heading = page.locator(scripts ? '#root h1' : '#first h1');
      await expect(heading, path).toBeVisible();
      const box = await heading.boundingBox();
      await c.close();
      return box ? [box.x, box.y, box.width, box.height].map(Math.round) : [];
    };
    // The first run has an empty database: no records to open.
    const records = process.env.E2E_RUN === 'numune' ? ['/yer/kend-a', '/kitabxana/asiq-seneti-ve-musiqi-enenesi-numune'] : [];
    for (const path of ['/', '/havalar', '/goyce', '/haqqinda/teqdim', ...records]) {
      const [first, own] = [await at(path, false), await at(path, true)];
      // A pixel is rounding: the heading of the home page is centred.
      const off = own.map((v, i) => Math.abs(v - (first[i] ?? Infinity)));
      expect(Math.max(...off), `${path}: ${first.join(' ')} → ${own.join(' ')}`).toBeLessThanOrEqual(1);
    }
  });
}
