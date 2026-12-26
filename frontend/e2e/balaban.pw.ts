import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { shot } from './cmsRows';
import { newsDoc, stub } from './cmsStub';
import { layoutAudit } from './layoutAudit';

// «Balaban» (Ganjali 25.12): a card with «3D», a page like that of the saz,
// the same studio without playing.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: process.env.PW_CHROMIUM } });

const axe = async (page: Page, box: string) => {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const { violations } = await new AxeBuilder({ page }).include(box).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).join()}`)).toEqual([]);
};

for (const width of [1440, 390]) {
  test(`balaban ${String(width)}: the card, the page, the model from every side`, async ({ page }) => {
    test.setTimeout(150_000); // WebGL without a graphics card
    const bad: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
    page.on('pageerror', (e) => bad.push(e.message));
    const files: string[] = [];
    page.on('request', (r) => files.push(r.url()));
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ashiq-aletleri');
    const card = page.locator('.thing').filter({ has: page.getByRole('link', { name: 'Balaban', exact: true }) });
    await expect(card.getByText('3D', { exact: true })).toBeVisible();
    await expect.poll(() => card.locator('img').evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0);
    await card.scrollIntoViewIfNeeded();
    await shot(page, `s34-aletler-${String(width)}`, page.locator('.things'));
    await card.getByRole('link', { name: 'Balaban', exact: true }).click();

    await expect(page).toHaveURL(/\/ashiq-aletleri\/balaban$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Balaban');
    await expect(page.locator('.phead-badges').getByText('Mənbə yoxlanılır')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Balaban necə qurulub?' })).toBeVisible();
    await expect(page.getByRole('tab')).toHaveText([/Qamış$/, /Sıxac$/, /Gövdə$/, /Barmaq dəlikləri$/, /Arxa dəlik$/]);
    await expect(page.locator('.sources li')).toHaveCount(2); // the numbers are from the museum
    await expect(page.locator('.anat').getByText('3D modelin müəllifi: Ganjali İmanov')).toBeVisible();
    await expect(page.locator('.phead-badges').getByText('Açıq giriş')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(files.filter((f) => /view3d|\.glb/.test(f))).toEqual([]); // nothing before it is asked for
    expect(await layoutAudit(page)).toEqual([]);
    await axe(page, 'main');
    await page.locator('.anat img').scrollIntoViewIfNeeded();
    await shot(page, `s34-balaban-${String(width)}`, page.locator('body'));

    await page.getByRole('button', { name: '3D-də bax' }).click();
    const model = page.getByRole('img', { name: /^Balabanın 3D modeli/ });
    await expect(model).toBeVisible();
    expect(files.filter((f) => f.endsWith('.glb')).map((f) => /assets\/(\w+)/.exec(f)?.[1])).toEqual(['balaban']);
    await expect(page.getByRole('button', { name: 'Çal', exact: true })).toHaveCount(0);
    await page.waitForTimeout(1300);
    const look = async () => (await page.locator('.saz-view canvas').screenshot()).toString('base64');
    let was = await look();
    for (const b of ['Yan', 'Arxa', 'Qamış yaxından', 'Dəliklər yaxından', 'Ön', 'Sıfırla', 'Yaxınlaşdır', 'Sağa çevir']) {
      await page.getByRole('button', { name: b, exact: true }).click();
      await page.waitForTimeout(1200);
      const now = await look();
      expect(now === was, b).toBe(false);
      was = now;
    }
    // The thumb hole is at the back: the camera goes round to it.
    await page.getByRole('tab', { name: 'Arxa dəlik' }).click();
    await page.waitForTimeout(1300);
    await expect(page.getByRole('tabpanel').getByRole('heading')).toHaveText('Arxa dəlik');
    await expect(page.locator('.saz3d .hs.on')).toBeVisible();
    await expect(page.getByRole('button', { name: '4. Barmaq dəlikləri' })).toBeHidden();
    await axe(page, '.anat');
    await page.getByRole('button', { name: 'Sıfırla' }).click();
    await page.waitForTimeout(1200);
    await page.locator('.saz-view').evaluate((e) => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); });
    await shot(page, `s34-balaban-3d-${String(width)}`);

    await page.getByRole('button', { name: 'Böyük ekran' }).click();
    const studio = page.getByRole('dialog', { name: 'Üçölçülü balaban' });
    await expect(studio).toBeVisible();
    await expect(studio.getByText('3D modelin müəllifi: Ganjali İmanov')).toBeVisible();
    await studio.getByRole('tab', { name: 'Qamış' }).click();
    await page.waitForTimeout(1300);
    await shot(page, `s34-balaban-ekran-${String(width)}`);
    await studio.getByRole('button', { name: 'Bağla', exact: true }).click();
    await page.getByRole('button', { name: '2D-yə qayıt' }).click();
    await expect(page.getByAltText('Balaban — qamışlı nəfəsli alət')).toBeVisible();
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
  await open('balaban');
  await expect(page.getByText('3D model: var')).toBeVisible();
  await open('qaval');
  await expect(page.getByText('3D model: yoxdur')).toBeVisible();
});
