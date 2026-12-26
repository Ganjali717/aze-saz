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

// Ganjali 25.12: Cloudflare's free plan sends to confirmed addresses only.
test('an address that is not confirmed at Cloudflare: a mark, and a hint for a new editor', async ({ page }) => {
  await stub(page);
  let verifyMail = true;
  await page.route(/\/api\/v1\/cms\/invites$/, (r) => r.fulfill({ json: { items: [], verifyMail } }));
  await page.route(/\/api\/v1\/cms\/users\?/, (r) => r.fulfill({ json: { items: [
    { id: 'u1', email: 'redaktor@example.az', role: 'super_admin', active: true, createdAt: '2026-12-01T10:00:00Z' },
    { id: 'u2', email: 'leyla.q@example.az', role: 'content_editor', active: true, createdAt: '2026-12-01T10:00:00Z', mailUnverified: true },
  ], total: 2, page: 1, pageSize: 50 } }));
  const hint = page.getByText('Bu e-poçt Cloudflare-də təsdiqlənməlidir, əks halda şifrə bərpası işləməyəcək');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/cms/istifadeci');
    await expect(page.getByText('e-poçt Cloudflare-də təsdiqlənməyib')).toHaveCount(1);
    await expect(page.getByRole('row', { name: /leyla/ }).getByText('e-poçt Cloudflare-də təsdiqlənməyib')).toBeVisible();
    await page.getByRole('button', { name: '+ Redaktor dəvət et' }).click();
    await expect(hint).toBeVisible();
    await expect(page.getByLabel('E-poçt')).toHaveAccessibleDescription(/Cloudflare/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await axe(page);
    await shot(page, `c7-cloudflare-${String(width)}`);
  }
  // With another mail service there is nothing to confirm.
  verifyMail = false;
  await page.goto('/cms/istifadeci');
  await page.getByRole('button', { name: '+ Redaktor dəvət et' }).click();
  await expect(page.getByLabel('E-poçt')).toBeVisible();
  await expect(hint).toHaveCount(0);
});
