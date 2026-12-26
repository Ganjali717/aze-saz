import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { shot } from './cmsRows';
import { newsDoc, stub } from './cmsStub';
import { layoutAudit } from './layoutAudit';

// The instruments with a model (Ganjali 25.12 and 26.12): a card with «3D», a
// page like that of the saz, the same studio without playing.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: process.env.PW_CHROMIUM } });

const axe = async (page: Page, box: string) => {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const { violations } = await new AxeBuilder({ page }).include(box).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).join()}`)).toEqual([]);
};

interface Case { slug: string; name: string; of: string; studio: string; alt: string; parts: string[]; sources: number; views: string[]; back?: { part: string; hidden: string }; near: string }
const CASES: Case[] = [
  {
    slug: 'balaban', name: 'Balaban', of: 'Balabanın', studio: 'Üçölçülü balaban', alt: 'Balaban — qamışlı nəfəsli alət',
    parts: ['Qamış', 'Sıxac', 'Gövdə', 'Barmaq dəlikləri', 'Arxa dəlik'], sources: 2, near: 'Qamış',
    views: ['Yan', 'Arxa', 'Qamış yaxından', 'Dəliklər yaxından', 'Ön'], back: { part: 'Arxa dəlik', hidden: '4. Barmaq dəlikləri' },
  },
  {
    slug: 'zurna', name: 'Zurna', of: 'Zurnanın', studio: 'Üçölçülü zurna', alt: 'Zurna — aşağıya doğru genişlənən nəfəsli alət',
    parts: ['Qamış', 'Tağalaq', 'Mil', 'Gövdə', 'Barmaq dəlikləri', 'Arxa dəlik'], sources: 3, near: 'Tağalaq',
    views: ['Yan', 'Arxa', 'Qamış yaxından', 'Dəliklər yaxından', 'Ön'], back: { part: 'Arxa dəlik', hidden: '5. Barmaq dəlikləri' },
  },
  {
    slug: 'nagara', name: 'Nağara', of: 'Nağaranın', studio: 'Üçölçülü nağara', alt: 'Nağara — iki üzünə dəri çəkilmiş zərb aləti, üstündə iki çubuq',
    parts: ['Dəri üz', 'Gövdə', 'Kəndir', 'Kəmər', 'Yoğun çubuq', 'Nazik çubuq'], sources: 2, near: 'Yoğun çubuq',
    views: ['Yan', 'Arxa', 'Yuxarıdan', 'Çubuqlar yaxından', 'Ön'],
  },
];

for (const c of CASES) for (const width of [1440, 390]) {
  test(`${c.slug} ${String(width)}: the card, the page, the model from every side`, async ({ page }) => {
    test.setTimeout(150_000); // WebGL without a graphics card
    const bad: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
    page.on('pageerror', (e) => bad.push(e.message));
    const files: string[] = [];
    page.on('request', (r) => files.push(r.url()));
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ashiq-aletleri');
    const card = page.locator('.thing').filter({ has: page.getByRole('link', { name: c.name, exact: true }) });
    await expect(card.getByText('3D', { exact: true })).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.locator('img').evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0);
    await shot(page, `s34-aletler-${String(width)}`, page.locator('.things'));
    await card.getByRole('link', { name: c.name, exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`/ashiq-aletleri/${c.slug}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(c.name);
    await expect(page.locator('.phead-badges').getByText('Mənbə yoxlanılır')).toBeVisible();
    await expect(page.locator('.phead-badges').getByText('Açıq giriş')).toBeVisible();
    await expect(page.getByRole('heading', { name: `${c.name} necə qurulub?` })).toBeVisible();
    await expect(page.getByRole('tab')).toHaveText(c.parts.map((p) => new RegExp(`${p}$`)));
    await expect(page.locator('.sources li')).toHaveCount(c.sources); // the numbers have a source
    await expect(page.locator('.anat').getByText('3D modelin müəllifi: Ganjali İmanov')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(files.filter((f) => /view3d|\.glb/.test(f))).toEqual([]); // nothing before it is asked for
    expect(await layoutAudit(page)).toEqual([]);
    await axe(page, 'main');
    await page.locator('.anat img').scrollIntoViewIfNeeded();
    await shot(page, `s34-${c.slug}-${String(width)}`, page.locator('body'));

    await page.getByRole('button', { name: '3D-də bax' }).click();
    await expect(page.getByRole('img', { name: new RegExp(`^${c.of} 3D modeli`) })).toBeVisible();
    expect(files.filter((f) => f.endsWith('.glb')).map((f) => /assets\/(\w+)/.exec(f)?.[1])).toEqual([c.slug]);
    await expect(page.getByRole('button', { name: 'Çal', exact: true })).toHaveCount(0);
    await page.waitForTimeout(1300);
    const look = async () => (await page.locator('.saz-view canvas').screenshot()).toString('base64');
    let was = await look();
    for (const b of [...c.views, 'Sıfırla', 'Yaxınlaşdır', 'Sağa çevir']) {
      await page.getByRole('button', { name: b, exact: true }).click();
      await page.waitForTimeout(1200);
      const now = await look();
      expect(now === was, b).toBe(false);
      was = now;
    }
    if (c.back) {
      // This part is at the back: the camera goes round to it.
      await page.getByRole('tab', { name: c.back.part }).click();
      await page.waitForTimeout(1300);
      await expect(page.getByRole('tabpanel').getByRole('heading')).toHaveText(c.back.part);
      await expect(page.locator('.saz3d .hs.on')).toBeVisible();
      await expect(page.getByRole('button', { name: c.back.hidden })).toBeHidden();
    }
    await axe(page, '.anat');
    await page.getByRole('button', { name: 'Sıfırla' }).click();
    await page.waitForTimeout(1200);
    await page.locator('.saz-view').evaluate((e) => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); });
    await shot(page, `s34-${c.slug}-3d-${String(width)}`);

    await page.getByRole('button', { name: 'Böyük ekran' }).click();
    const studio = page.getByRole('dialog', { name: c.studio });
    await expect(studio).toBeVisible();
    await expect(studio.getByText('3D modelin müəllifi: Ganjali İmanov')).toBeVisible();
    await studio.getByRole('tab', { name: c.near }).click();
    await page.waitForTimeout(1300);
    await shot(page, `s34-${c.slug}-ekran-${String(width)}`);
    await studio.getByRole('button', { name: 'Bağla', exact: true }).click();
    await page.getByRole('button', { name: '2D-yə qayıt' }).click();
    await expect(page.getByAltText(c.alt)).toBeVisible();
    expect(bad).toEqual([]);
  });
}

test('the office says whether an instrument has a model', async ({ page }) => {
  await stub(page);
  // The stub would answer the history with the list of materials.
  await page.route('**/api/v1/cms/items/instrument/*/versions', (r) => r.fulfill({ json: { items: [] } }));
  const open = async (slug: string) => {
    await page.route(`**/api/v1/cms/items/instrument/${slug}`, (r) => r.fulfill({
      json: { ...newsDoc, kind: 'instrument', id: slug, relations: [], fields: { slug, image: null, name: slug, altNames: [], summary: null, description: null, history: null, tradition: null, strings: null, frets: null, parts: [], images: [] } },
    }));
    await page.goto(`/cms/material/instrument/${slug}`);
  };
  for (const { slug } of CASES) {
    await open(slug);
    await expect(page.getByText('3D model: var')).toBeVisible();
  }
  await open('qaval');
  await expect(page.getByText('3D model: yoxdur')).toBeVisible();
});
