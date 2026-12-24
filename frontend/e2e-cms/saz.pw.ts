import { expect, test } from '@playwright/test';

// The first run has no sample data, only `migrate` and `reference sync`, as
// staging and production do: the page of the saz is there all the same.
test('the page of the saz exists without any sample data', async ({ page }) => {
  const res = await page.goto('/ashiq-aletleri/saz');
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle(/^Saz/);
  await expect(page.getByRole('heading', { name: 'Saz necə qurulub?' })).toBeVisible();
  await expect(page.locator('main').getByText('Nümunə', { exact: true })).toHaveCount(0);
  await expect(page.locator('.sources li')).toHaveCount(1);
  const dress = await page.goto('/ashiq-geyimi');
  expect(dress?.status()).toBe(200);
  await expect(page).toHaveTitle(/^Aşıq geyimi/);
});
