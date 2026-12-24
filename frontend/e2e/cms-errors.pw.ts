import { expect, test } from '@playwright/test';

// Audit A-012/A-013: when the CMS API fails, every section says so — not an
// empty list that looks like «no data», not an endless «Yüklənir».
const sections = ['panel', 'material', 'secere', 'material/ashiq/ashiq-a', 'moderasiya', 'istifadeci', 'audit', 'seo', 'menyu', 'zibil', 'ayarlar'];
for (const s of sections) {
  test(`API error is shown on /cms/${s}`, async ({ page }) => {
    await page.route('**/api/v1/cms/**', async (route) => {
      if (route.request().url().endsWith('/cms/session')) {
        await route.fulfill({ json: { user: { id: 'u1', email: 'redaktor@example.az', role: 'super_admin', csrfToken: 'x' } } });
        return;
      }
      await route.fulfill({ status: 500, json: { error: { code: 'internal', message: 'internal server error' } } });
    });
    await page.goto(`/cms/${s}`);
    await expect(page.locator('.cms-content [role=alert]').first()).toContainText('Serverdə xəta baş verdi. Bir az sonra yenidən cəhd edin.', { timeout: 5000 });
    await expect(page.locator('body')).not.toContainText('internal server error');
    await expect(page.locator('.cms-content')).not.toContainText('Yüklənir');
  });
}
