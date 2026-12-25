import { expect, test, type Page } from '@playwright/test';
import { shot } from './cmsRows';

const speak = async (page: Page, lang: 'EN' | 'RU') => {
  await page.locator('.lang').getByRole('button', { name: lang, exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', lang.toLowerCase());
};
const words = (page: Page, sel: string) => page.locator(sel).evaluate((x: HTMLInputElement) => x.validationMessage);

// QA #246: the browser is English here, the site is not.
test('an empty field answers in the language of the site', async ({ page }) => {
  await page.goto('/haqqinda/elaqe');
  const check = () => page.locator('form.pform').evaluate((f: HTMLFormElement) => f.reportValidity());
  expect(await check()).toBe(false);
  expect(await words(page, 'input[name=ad]')).toBe('Bu xananı doldurun.');
  await speak(page, 'RU');
  await check();
  expect(await words(page, 'input[name=ad]')).toBe('Заполните это поле.');
  await page.locator('input[name=ad]').fill('Elçin');
  expect(await words(page, 'input[name=ad]')).toBe('');
  await page.locator('input[name=email]').fill('elcin');
  await page.locator('textarea[name=mesaj]').fill('Salam');
  await check();
  expect(await words(page, 'input[name=email]')).toContain('Напишите адрес полностью');
  expect(await words(page, 'input[name=consent]')).toBe('Поставьте отметку, чтобы продолжить.');
  await page.locator('input[name=email]').fill('e@example.az');
  await page.locator('input[name=consent]').check();
  expect(await check()).toBe(true); // our words do not keep a good form back
  await page.locator('.pform-check').screenshot({ path: `${process.env.SHOTS_DIR ?? 'test-results'}/s32-galocka.png` });
});

// QA #239.
test('periods and groups in Russian and English', async ({ page }) => {
  await page.goto('/ashiqlar');
  await speak(page, 'RU');
  await expect(page.locator('.people').first()).toContainText(/[XVI]+ в\./);
  await expect(page.locator('main')).not.toContainText('əsr');
  await speak(page, 'EN');
  await expect(page.locator('.people').first()).toContainText(/\d+(st|nd|rd|th) century/);
  await expect(page.locator('main')).not.toContainText('əsr');
});

// QA #247 and #245.
test('columns are generations; «Göyçə» once; no dash for a year', async ({ page }) => {
  await page.goto('/ashiqlar/ustad-sagird');
  await expect(page.locator('.line-axis span').first()).toHaveText('1-ci nəsil');
  await shot(page, 's32-nesiller-1440');
  await page.route('**/api/v1/places/goyce', async (r) => {
    const res = await r.fetch();
    const p = (await res.json()) as object;
    const link = (slug: string, name: string) => ({ ...p, slug, name });
    return r.fulfill({ response: res, json: { ...p, name: 'Ağkilsə', chain: [link('agkilse', 'Ağkilsə'), link('basarkecer', 'Basarkeçər rayonu'), link('goyce', 'Göyçə')] } });
  });
  await page.goto('/yer/goyce');
  await expect(page.locator('.phead nav')).toHaveText('Ana səhifəGöyçəGöyçənin rayonlarıBasarkeçər rayonuAğkilsə');
  await page.route('**/api/v1/ashiqs/numune-asiq-2', async (r) => {
    const res = await r.fetch();
    return r.fulfill({ response: res, json: { ...((await res.json()) as object), birthYear: 1911, deathYear: 1942 } });
  });
  await page.goto('/ashiq/numune-asiq-2');
  await expect(page.locator('.life li')).not.toHaveCount(0);
  await expect(page.locator('.life b')).toHaveText(['1911', '1942']);
});
