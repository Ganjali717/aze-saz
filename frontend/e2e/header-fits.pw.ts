import { expect, test, type Page } from '@playwright/test';
import { shot } from './cmsRows';

// QA #221: with the radio button the languages went over the edge, and there
// was no way back from Russian. The sample data has no recordings, so the
// button is given one here.
const recording = {
  id: 'm', slug: 'm', title: 'Yanıq Kərəmi', type: 'ifa', kind: 'audio', durationS: 60, files: { audio: { url: '/x.m4a' } },
  sourceStatus: 'confirmed', rights: 'open', isSample: false, updatedAt: '2026-12-25T00:00:00Z',
};
const LANGS = ['AZ', 'EN', 'RU'] as const;

async function overflow(page: Page) {
  return page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const bar = document.querySelector('.site-header .hdr');
    if (!bar) return ['no header'];
    const seen = [...bar.querySelectorAll('a, button, select')].filter((x) => !x.closest('.mega') && x.getClientRects().length > 0).map((x) => ({ x, r: x.getBoundingClientRect() }));
    const name = (x: Element) => (x.getAttribute('aria-label') ?? x.textContent).trim();
    const out = seen.filter(({ r }) => r.right > w + 0.5 || r.left < -0.5).map(({ x, r }) => `${name(x)}: ${String(Math.round(r.right - w))}px over the edge`);
    // Squeezed neighbours lie on each other.
    seen.sort((a, b) => a.r.left - b.r.left);
    seen.forEach(({ x, r }, i) => {
      const n = seen.at(i + 1);
      if (n && n.r.left < r.right - 0.5) out.push(`${name(x)} is under ${name(n.x)}`);
    });
    return out;
  });
}

for (const path of ['/ashiqlar', '/']) {
  test(`the header fits every width and language ${path}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.route('**/api/v1/media?*', (r) => r.fulfill({ json: { items: [recording], total: 1, facets: {}, nextCursor: null } }));
    await page.setViewportSize({ width: 1920, height: 800 });
    await page.goto(path);
    await expect(page.locator('.radio-pill')).toBeVisible();
    const bad: string[] = [];
    for (const lang of LANGS) {
      await page.setViewportSize({ width: 1920, height: 800 });
      await page.locator('.lang').getByRole('button', { name: lang, exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', lang.toLowerCase());
      for (const width of [320, 360, 390, 768, 1024, 1240, 1280, 1366, 1440, 1480, 1536, 1599, 1600, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        bad.push(...(await overflow(page)).map((x) => `${lang} ${String(width)}: ${x}`));
        if (lang === 'RU' && path === '/ashiqlar' && [1280, 1440, 320].includes(width)) await shot(page, `s30-basliq-ru-${String(width)}`);
      }
    }
    expect(bad).toEqual([]);
  });
}
