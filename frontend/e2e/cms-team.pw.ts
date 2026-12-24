import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { stub } from './cmsStub';

for (const width of [1440, 390]) {
  test(`team, profile and invitation ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stub(page);
    const fits = async () => { expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0); };
    await page.goto('/cms/istifadeci');
    await expect(page.getByText('Dəvət göndərilib')).toBeVisible();
    await fits();
    await shot(page, `c7-komanda-${String(width)}`);
    await page.getByRole('button', { name: '+ Redaktor dəvət et' }).click();
    await page.getByLabel('E-poçt').fill('yeni@example.az');
    await axe(page);
    await page.getByRole('button', { name: 'Dəvət keçidi yarat' }).click();
    await expect(page.getByLabel('Keçid', { exact: true })).toHaveValue(/\/cms\/devet#/);
    await axe(page);

    await page.goto('/cms/profil');
    await expect(page.getByText('bu cihaz')).toBeVisible();
    await axe(page);
    await fits();
    await shot(page, `c7-profil-${String(width)}`);

    await page.goto('/cms/devet#x');
    await expect(page.getByRole('img', { name: 'Təsdiqləmə tətbiqi üçün QR kod' })).toBeVisible();
    await axe(page);
    await fits();
    await shot(page, `c7-devet-${String(width)}`);
  });
}
