import { expect, test } from '@playwright/test';
import { axe, dashboard, session, shot } from './cmsRows';

const doc = {
  kind: 'news', id: 'news-numune', workflow: 'draft', updatedAt: '2026-12-23T10:00:00Z', relations: [], nextStates: ['in_edit'],
  fields: { slug: 'numune', title: 'Nümunə xəbər', category: 'Tədbir', date: null, lead: 'Qısa mətn', body: 'Mətn' },
  editorial: { sourceStatus: 'checking', rights: 'open', editorNote: null, sourceIds: ['src-1'], isSample: true },
  readiness: { filled: 85, missingRequired: ['date'], missingRecommended: [] },
};

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`editor ${String(width)}: a date is marked «naməlum»`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.route('**/api/v1/cms/**', (route) => {
      const p = new URL(route.request().url()).pathname;
      const json = p.endsWith('/session') ? session : p.endsWith('/dashboard') ? dashboard : p.endsWith('/items/news/news-numune') ? doc : { items: [] };
      return route.fulfill({ json });
    });
    await page.goto('/cms/material/news/news-numune');
    const mark = page.getByRole('checkbox', { name: 'Tarix: Naməlum' });
    const date = page.getByLabel('Tarix', { exact: true });
    await date.fill('2026');
    await mark.focus();
    await page.keyboard.press('Space');
    await expect(mark).toBeChecked();
    await expect(date).toHaveValue('');
    await shot(page, `c3-redaktor-${String(width)}`);
    await axe(page);
    await date.fill('2026-12-23');
    await expect(mark).not.toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
