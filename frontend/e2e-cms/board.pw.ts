import { expect, test } from '@playwright/test';
import { signIn } from './signIn';

// The board on the real server: a new item is dragged from «Qaralama» to
// «Redaktədə», stays there after a reload, and is taken back.
test('a draft is dragged into work and taken back', async ({ page }) => {
  test.setTimeout(90_000); // the sign-in may wait for a new code
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page, 'demo-admin@goyce.local');
  const term = `Lövhə sınağı ${process.env.E2E_RUN ?? ''}`;
  await page.goto('/cms/yeni/glossary');
  await page.getByLabel('Ünvan adı (slug)').fill(`lovhe-${process.env.E2E_RUN ?? 'e2e'}`);
  await page.getByLabel('Termin', { exact: true }).fill(term);
  await page.getByRole('button', { name: 'Qaralama yarat' }).click();
  await expect(page).toHaveURL(/\/cms\/material\/glossary\//, { timeout: 15_000 });
  await page.goto('/cms/panel');
  const col = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(col('Qaralama')).toContainText(term);
  const a = await page.getByText(term).boundingBox();
  const b = await col('Redaktədə').boundingBox();
  if (!a || !b) throw new Error('no box');
  await page.mouse.move(a.x + 5, a.y + 5);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + 20, { steps: 4 });
  await page.mouse.move(b.x + 100, b.y + 50, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.cms-toast')).toContainText('Redaktədə mərhələsinə keçdi');
  await page.reload();
  await expect(col('Redaktədə')).toContainText(term);
  await page.getByRole('button', { name: `Mərhələni dəyiş: ${term}` }).click();
  await col('Redaktədə').getByRole('button', { name: /Qaralama/ }).click();
  await expect(col('Qaralama')).toContainText(term);
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(col('Redaktədə')).toContainText(term);
});
