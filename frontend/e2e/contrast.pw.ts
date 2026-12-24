import { expect, test } from '@playwright/test';
import { stub } from './cmsStub';
import { auditContrast } from './contrastAudit';
import { routes } from './routes';

// Contrast of every page in every state (contrastAudit.ts), in the built-in
// colours. The other palettes: themes.pw.ts; the vision modes: vision.pw.ts.
for (const width of [1440, 375]) {
  test.describe(`contrast ${String(width)}`, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch: width < 500, reducedMotion: 'reduce', bypassCSP: true });
    for (const r of routes) {
      test(r.name, async ({ page }) => {
        await page.goto(r.path);
        await page.locator('.page-loading').first().waitFor({ state: 'detached', timeout: 15_000 }).catch(() => undefined);
        await page.waitForLoadState('networkidle');
        const found = await auditContrast(page, r.path);
        expect(found, JSON.stringify(found, null, 1)).toEqual([]);
      });
    }
    // The CMS with its own palette (EM 23.12).
    for (const path of ['login', 'panel', 'material', 'material/news/news-numune', 'yeni', 'ayarlar', 'moderasiya', 'audit']) {
      test(`cms/${path}`, async ({ page }) => {
        if (path !== 'login') await stub(page);
        else await page.route('**/api/v1/cms/**', (r) => r.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'x' } } }));
        await page.goto(`/cms/${path}`);
        await expect(page.locator(path === 'login' ? '.cms-auth' : '.cms-rail')).toBeVisible();
        await page.waitForLoadState('networkidle');
        const found = await auditContrast(page, path);
        expect(found, JSON.stringify(found, null, 1)).toEqual([]);
      });
    }
  });
}
