import { expect, test } from '@playwright/test';
import { shot } from './cmsRows';
import { layoutAudit } from './layoutAudit';
import { many } from './many';
import { routes } from './routes';

// The layout standard on every public page with lists of 0, 1, 2, 9 and 30
// (EM 24.12): the small sample seed hid what real numbers broke.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: process.env.PW_CHROMIUM } });
const pages = [...routes.filter((r) => !r.path.startsWith('/cms')), { name: 'village', path: '/yer/kend-a' }];

for (const n of [0, 1, 2, 9, 30]) {
  for (const r of pages) {
    test(`layout with ${String(n)}: ${r.name}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await many(page, n);
      const bad: string[] = [];
      for (const width of n === 1 || n === 30 ? [1440, 1024, 768, 390] : [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        if (width === 1440) await page.goto(r.path);
        await page.waitForLoadState('networkidle');
        const map = page.locator('.goyce-map');
        if (await map.count()) {
          await map.scrollIntoViewIfNeeded();
          await expect(map).not.toHaveAttribute('data-state', 'wait', { timeout: 30_000 });
        }
        bad.push(...(await layoutAudit(page)).map((x) => `${String(width)}: ${x}`));
      }
      expect(bad).toEqual([]);
    });
  }
}

for (const [width, pad] of [[1440, 32], [390, 24]] as const) {
  test(`the footer has air under it at ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/haqqinda/missiya');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => { window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); });
    const at = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? new DOMRect();
      const bar = box('.tabbar');
      return { line: box('.fbottom').bottom, foot: box('.site-footer').bottom, floor: bar.height > 0 ? bar.top : window.innerHeight };
    });
    expect(at.foot - at.line).toBeCloseTo(pad, 0);
    // The bar of the phone does not lie over it.
    expect(at.foot).toBeLessThanOrEqual(at.floor + 1);
    await page.locator('.site-footer').scrollIntoViewIfNeeded();
    await shot(page, `s14-footer-${String(width)}`);
  });
}

test('the village: a long list opens in place', async ({ page }) => {
  await many(page, 30);
  await page.goto('/yer/kend-a');
  const cards = page.locator('#asiqlar article');
  await expect(cards).toHaveCount(9);
  await page.getByRole('button', { name: 'Hamısını göstər (30)' }).click();
  await expect(cards).toHaveCount(30);
  await expect(page.getByRole('link', { name: /Siyahıda filtrlə/ })).toHaveAttribute('href', '/ashiqlar?place=kend-a');
});
