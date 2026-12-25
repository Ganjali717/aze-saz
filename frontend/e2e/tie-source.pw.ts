import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { shot } from './cmsRows';

// QA #222: each tie of a tune to an ashiq names its source on both pages.
for (const width of [1440, 390, 320]) {
  test(`the source of a tie ${String(width)}`, async ({ page }) => {
    await page.route('**/api/v1/havas/goyce-gulu', async (r) => {
      const res = await r.fetch();
      const h = (await res.json()) as { ashiqs: object[] };
      h.ashiqs = h.ashiqs.map((a) => ({ ...a, source: { title: 'Explanatory dictionary of ashyg art', citation: null, url: 'https://ashygart.musigi-dunya.az/' }, page: 'g.html' }));
      return r.fulfill({ response: res, json: h });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/hava/goyce-gulu');
    const row = page.locator('.rel-group li').first();
    await expect(row).toContainText('Mənbə: Explanatory dictionary of ashyg art, g.html');
    await expect(row.getByRole('link', { name: 'Explanatory dictionary of ashyg art' })).toHaveAttribute('href', 'https://ashygart.musigi-dunya.az/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // The page fades in: the contrast is that of the page at rest.
    await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running' || x.effect?.getTiming().iterations === Infinity));
    const { violations } = await new AxeBuilder({ page }).include('.rel-group').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await row.scrollIntoViewIfNeeded();
    await page.evaluate(() => { document.querySelector('.rel-group')?.scrollIntoView({ block: 'center' }); });
    await page.waitForTimeout(400);
    await shot(page, `s31-elaqe-menbe-${String(width)}`);
    // The answer of the server itself carries the source.
    const seen = (await (await page.request.get('/api/v1/havas/goyce-gulu')).json()) as { ashiqs: { source?: { title: string } }[] };
    expect(seen.ashiqs.length).toBeGreaterThan(0);
    expect(seen.ashiqs.every((a) => a.source?.title)).toBe(true);
  });
}
