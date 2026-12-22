import { expect, test, type Page } from '@playwright/test';

// EM, CMS shell: /cms/* is its own frame (no public header/topbar/footer),
// working-tool type (labels ≥ 12px, h1 24–28px), content ≤ 1440px. The CMS
// API is stubbed: the e2e server has no database. SHOTS_DIR saves the
// screenshots for MORNING.md.
const session = { user: { id: 'u1', email: 'redaktor@example.az', role: 'super_admin', csrfToken: 'x' } };
const dashboard = {
  dashboard: {
    workflow: { draft: 12, in_edit: 3, in_review: 4, approved: 1, published: 38 },
    byKind: {
      ashiq: { draft: 5, in_review: 2, published: 18 },
      hava: { draft: 4, in_edit: 3, published: 11 },
      poem: { draft: 3, in_review: 2, approved: 1, published: 9 },
    },
    newInbox: 2,
    trash: 1,
    redirects: 6,
    recentAudit: [{ id: 1, at: '2026-12-22T08:10:00Z', actor: 'redaktor@example.az', action: 'workflow:published', entity: 'item', entityId: 'ashiq/numune-asiq-1' }],
  },
  sitemap: { urls: 214, builtAt: '2026-12-22T08:00:00Z' },
};
const items = {
  items: Array.from({ length: 8 }, (_, i) => ({
    kind: i % 2 ? 'hava' : 'ashiq',
    id: `numune-${i + 1}`,
    slug: `numune-${i + 1}`,
    title: i % 2 ? `Nümunə hava ${i + 1}` : `Nümunə aşıq ${i + 1}`,
    workflow: ['draft', 'in_edit', 'in_review', 'published'][i % 4],
    sourceStatus: 'checking',
    rights: 'open',
    isSample: true,
    updatedAt: '2026-12-21T10:00:00Z',
  })),
  nextCursor: null,
};

async function stub(page: Page) {
  await page.route('**/api/v1/cms/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = p.endsWith('/cms/session') ? session : p.endsWith('/cms/dashboard') ? dashboard : p.endsWith('/cms/items') ? items : {};
    await route.fulfill({ json });
  });
}

for (const width of [1440, 1920]) {
  test(`CMS frame at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await stub(page);
    for (const path of ['/cms/panel', '/cms/material']) {
      await page.goto(path);
      await expect(page.locator('h1.cms-title')).toBeVisible();
      await expect(page.locator('.topbar, .site-header, footer, .mega')).toHaveCount(0);
      const top = await page.locator('.cms-top').boundingBox();
      expect(top?.height).toBeGreaterThanOrEqual(48);
      expect(top?.height).toBeLessThanOrEqual(56);
      const h1 = await page.locator('h1.cms-title').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      expect(h1).toBeGreaterThanOrEqual(24);
      expect(h1).toBeLessThanOrEqual(28);
      const content = await page.locator('.cms-content').boundingBox();
      expect(content?.width).toBeLessThanOrEqual(1440);
      // No visible text under 12px.
      const small = await page.evaluate(() => {
        const out: string[] = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const n = walk.currentNode;
          const el = n.parentElement;
          if (!el || !n.textContent?.trim()) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
          if (el.closest('.sr-only')) continue;
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (fs < 12) out.push(`${fs}px ${el.tagName.toLowerCase()}.${el.className}: ${n.textContent.trim().slice(0, 30)}`);
        }
        return out;
      });
      expect(small).toEqual([]);
      if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/cms${path.replace(/\//g, '-')}-${width}.png` });
    }
    // The sidebar folds to icons and stays folded.
    await page.getByRole('button', { name: 'Paneli yığ' }).click();
    await expect(page.locator('.cms-side .lbl').first()).toHaveCSS('width', '1px');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Paneli aç' })).toBeVisible();
    // Ctrl+K opens the CMS search.
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder('Bölmə və ya material axtarın…')).toBeFocused();
  });
}

test('CMS sidebar slides in below 1024px', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await stub(page);
  await page.goto('/cms/panel');
  await expect(page.locator('#cms-side')).toBeHidden();
  await page.getByRole('button', { name: 'Menyu' }).click();
  await expect(page.locator('#cms-side')).toBeVisible();
  await page.locator('#cms-side').getByRole('link', { name: 'Materiallar' }).click();
  await expect(page.locator('#cms-side')).toBeHidden();
});
