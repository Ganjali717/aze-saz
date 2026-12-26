import { expect, test } from '@playwright/test';
import { shot } from './cmsRows';

// «Aşıq alətləri» (Ganjali 24.12): the visitor chooses what to look at.
for (const [width, cols] of [[1440, 3], [820, 2], [390, 1]] as const) {
  test(`instruments ${String(width)}: cards in ${String(cols)} columns, each opens its page`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ashiq-aletleri');
    const cards = page.locator('.thing:not(.skeleton)');
    await expect(cards).toHaveCount(6); // the saz, the balaban, the zurna, the nagara, a sample and the dress
    await page.waitForLoadState('networkidle');
    expect(new Set(await cards.evaluateAll((l) => l.map((x) => Math.round(x.getBoundingClientRect().left)))).size).toBe(cols);
    await expect(page.getByText('Bu filtrlərlə heç nə tapılmadı')).toHaveCount(0);
    await expect(page.locator('.anat')).toHaveCount(0); // neither the saz nor the dress is spread out here
    await page.evaluate(() => document.fonts.ready);
    await shot(page, `s19-aletler-${String(width)}`, page.locator('body'));

    await cards.filter({ hasText: '3D' }).getByRole('link', { name: 'Saz', exact: true }).click();
    await expect(page).toHaveURL(/\/ashiq-aletleri\/saz$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saz');
    await expect(page.getByRole('heading', { name: 'Saz necə qurulub?' })).toBeVisible();
    await expect(page.getByRole('button', { name: '3D-də bax' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Təsvir', exact: true })).toBeVisible();
    await expect(page.locator('.sources li')).toHaveCount(1);
    await expect(page.locator('main').getByText('Nümunə', { exact: true })).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    await shot(page, `s19-saz-${String(width)}`, page.locator('body'));

    await page.goBack();
    await cards.getByRole('link', { name: 'Aşıq geyimi' }).click();
    await expect(page).toHaveURL(/\/ashiq-geyimi$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aşıq geyimi');
    await page.waitForLoadState('networkidle');
    await shot(page, `s19-geyim-${String(width)}`, page.locator('body'));
  });
}

test('the menu: «Aşıq alətləri» has two entries, by mouse and by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Əsas menyu' });
  await nav.getByRole('link', { name: 'Aşıqlar', exact: true }).hover();
  const group = nav.getByRole('group', { name: 'Aşıq alətləri' });
  await expect(group.getByRole('link')).toHaveCount(2);
  await expect(group.getByRole('link', { name: 'Alətlər' })).toHaveAttribute('href', '/ashiq-aletleri');
  await page.waitForTimeout(300);
  await shot(page, 's19-menyu-1440');
  await nav.getByRole('link', { name: 'Aşıqlar', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await expect(group.getByRole('link', { name: 'Aşıq geyimi' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/ashiq-geyimi$/);
});

test('without instruments the page says so, not that filters found nothing', async ({ page }) => {
  await page.route('**/api/v1/instruments?*', (r) => r.fulfill({ json: { items: [], total: 0, facets: {}, nextCursor: null } }));
  await page.goto('/ashiq-aletleri');
  await expect(page.getByText(/^Alətlər haqqında məlumat hazırlanır/)).toBeVisible();
  await expect(page.getByText('Bu filtrlərlə')).toHaveCount(0);
  await expect(page.getByRole('note')).toHaveCount(0);
  await expect(page.locator('main').getByRole('link', { name: 'Aşıq geyimi' })).toBeVisible();
  await shot(page, 's19-bos-1440');
});
