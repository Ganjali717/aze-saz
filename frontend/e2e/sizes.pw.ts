import { expect, test } from '@playwright/test';

// QA #244: the site is for elderly readers too: no text under 14 px, and the
// links named in the issue are 44 px high.
for (const width of [375, 1440]) {
  test(`text and targets ${String(width)}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    const small: string[] = [];
    for (const path of ['/', '/ashiqlar', '/ashiqlar/ustad-sagird', '/ashiq/numune-asiq-1', '/havalar', '/hava/goyce-gulu', '/goyce', '/goyce/rayonlar', '/kitabxana', '/media', '/haqqinda/missiya']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      small.push(...(await page.evaluate(() => {
        const out = new Set<string>();
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const el = n.parentElement;
          if (!el || !n.textContent?.trim() || el.closest('svg, script, style, [aria-hidden="true"], .sr-only') || el.getClientRects().length === 0) continue;
          const px = parseFloat(getComputedStyle(el).fontSize);
          if (px < 14) out.add(`${el.className || el.tagName} ${String(px)}`);
        }
        return [...out];
      })).map((x) => `${path} ${x}`));
    }
    expect(small).toEqual([]);
    // The sample data has no district of its own.
    await page.route('**/api/v1/places?*', async (r) => {
      const res = await r.fetch();
      const p = (await res.json()) as { items: object[] };
      return r.fulfill({ response: res, json: { ...p, items: p.items.map((x, i) => (i === 0 ? { ...x, level: 'rayon' } : x)) } });
    });
    await page.goto('/goyce/rayonlar');
    const box = await page.locator('.district h3 a').first().boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });
}
