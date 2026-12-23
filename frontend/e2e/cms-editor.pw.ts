import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { stub } from './cmsStub';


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
