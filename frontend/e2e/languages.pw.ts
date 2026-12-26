import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { audit } from './audit';
import { routes } from './routes';

// The site in English and Russian: words are longer than the Azerbaijani
// ones, so the layout is checked again, and no string is left behind.
const site = routes.filter((r) => !r.path.startsWith('/cms'));

for (const lang of ['en', 'ru'] as const) {
  for (const width of [375, 1024, 1440]) {
    test(`${lang} ${String(width)} px: nothing spills or overlaps`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: 900 });
      for (const r of site) {
        await page.goto(`/${lang}${r.path === '/' ? '' : r.path}`);
        await expect(page.locator('h1')).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        const x = await audit(page, width <= 1024);
        expect.soft({ over: Math.max(0, x.overflowX), small: x.small, outside: x.outside, overlaps: x.overlaps, spill: x.spill }, r.path).toEqual({ over: 0, small: [], outside: [], overlaps: [], spill: [] });
      }
    });
  }

  test(`${lang}: accessible, and the choice is kept`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: lang.toUpperCase(), exact: true }).click();
    await expect(page.getByRole('link', { name: lang === 'en' ? 'Poems' : 'Стихи', exact: true }).first()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${lang}$`));
    // By the menu, not by a link that says another language.
    await page.goto(`/${lang}/ashiqlar`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(lang === 'en' ? 'Ashiqs of Goycha' : 'Ашуги Гёйчи');
    await page.waitForLoadState('networkidle');
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
    // On a phone it is one list.
    await page.setViewportSize({ width: 375, height: 800 });
    await page.getByRole('combobox', { name: lang === 'en' ? 'Language' : 'Выбор языка' }).selectOption('az');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Göyçə aşıqları');
    // The office stays in Azerbaijani.
    await page.goto('/cms/login');
    await expect(page.locator('html')).toHaveAttribute('lang', 'az');
  });
}

test('every page has an address in each language, and the old links work', async ({ page }) => {
  await page.goto('/havalar?feature=audio');
  await page.getByRole('button', { name: 'RU', exact: true }).click();
  await expect(page).toHaveURL(/\/ru\/havalar\?feature=audio$/); // the same page, the same filter
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.locator('main .card-link, main h3 a').first().click();
  await expect(page).toHaveURL(/\/ru\/hava\//);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/ru\/hava\/[^/]+$/);
  const hrefs = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((l) => l.map((x) => [x.getAttribute('hreflang'), new URL((x as HTMLLinkElement).href).pathname.replace(/\/hava\/.*/, '/hava/…')]));
  expect(hrefs).toEqual([['az', '/hava/…'], ['en', '/en/hava/…'], ['ru', '/ru/hava/…'], ['x-default', '/hava/…']]);
  await page.getByRole('button', { name: 'AZ', exact: true }).click();
  await expect(page).toHaveURL(/:\d+\/hava\//);

  await page.goto('/ashiqlar?lang=en&letter=a');
  await expect(page).toHaveURL(/\/en\/ashiqlar\?letter=a$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ashiqs of Goycha');
  // The office is not to be found under a language.
  await page.goto('/ru/cms/login');
  await expect(page).toHaveURL(/:\d+\/cms\/login$/);
});

test('the choice is kept for the bare address of the site only', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'RU', exact: true }).click();
  await expect(page).toHaveURL(/\/ru$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/ru$/);
  await page.goto('/havalar'); // an Azerbaijani link stays one
  await expect(page.locator('html')).toHaveAttribute('lang', 'az');
  await page.goto('/ru');
  await page.getByRole('button', { name: 'AZ', exact: true }).click();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'az');
});
