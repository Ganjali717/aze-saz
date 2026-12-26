import { expect, test } from '@playwright/test';

// «Elmi kitabxana» is «Kitablar və məqalələr» now (Ganjali 25.12): one name
// wherever the section is named, in the three languages. Its address never
// changed, so every old link still opens it.
const names = {
  az: ['Kitablar və məqalələr', 'Elmi irs', 'Menyu'],
  en: ['Books and articles', 'Scholarship', 'Menu'],
  ru: ['Книги и статьи', 'Научное наследие', 'Меню'],
} as const;

for (const [lang, [name, group, menu]] of Object.entries(names)) {
  test(`${lang}: the section has one name in the menus, the page and its head`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/kitabxana?lang=${lang}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.locator('.crumbs').getByText(name, { exact: true })).toBeVisible();
    await expect(page).toHaveTitle(new RegExp(`^${name}`));
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', new RegExp(`^${name}`));
    await expect(page.getByRole('contentinfo').getByRole('link', { name, exact: true })).toHaveAttribute('href', /^(\/(en|ru))?\/kitabxana$/);
    const header = page.getByRole('banner');
    await header.getByRole('link', { name: group, exact: true }).hover();
    await expect(header.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
    // A book opened from an old link leads back under the same name.
    const book = page.locator('main a[href*="/kitabxana/"]').first();
    await page.goto((await book.getAttribute('href')) ?? '');
    await expect(page.locator('.crumbs').getByRole('link', { name })).toHaveAttribute('href', /^(\/(en|ru))?\/kitabxana$/);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: menu }).click();
    const sheet = page.getByRole('dialog');
    // Its group is open: the page belongs to it.
    await expect(sheet.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/elmi kitabxana|scientific library|научная библиотека/i);
  });
}
