import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { newsDoc, stub } from './cmsStub';


for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`editor ${String(width)}: a date is marked «naməlum»`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await stub(page);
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

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`editor ${String(width)}: Nigar changed the same field`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await stub(page);
    const item = '**/api/v1/cms/items/news/news-numune';
    const theirs = { ...newsDoc, rev: 5, fields: { ...newsDoc.fields, title: 'Nigarın başlığı' } };
    let stale = false;
    await page.route(item, (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: stale ? theirs : newsDoc });
      stale = true;
      return route.fulfill({ status: 409, json: { error: { code: 'stale', message: 'x' } } });
    });
    await page.route(`${item}/versions`, (route) => route.fulfill({ json: { items: [{ n: 2, action: 'item_updated', actorEmail: 'nigar.m@example.az', savedAt: '2026-12-23T10:00:00Z' }] } }));
    await page.goto('/cms/material/news/news-numune');
    await page.getByLabel('Başlıq', { exact: true }).fill('Mənim başlığım');
    const clash = page.locator('.cms-clash');
    await expect(clash).toContainText('Nigar M. bu materialı dəyişib. Siz də eyni sahələri dəyişmisiniz: Başlıq.');
    await clash.getByRole('button', { name: 'Müqayisə et' }).click();
    await expect(clash.locator('dd').first()).toContainText('Nigarın başlığı');
    await shot(page, `c3-toqqusma-${String(width)}`);
    await axe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
