import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { shot } from './cmsRows';

// The 3D saz (EM 24.12): opened on demand in place of the picture, the same
// parts and the same card; without WebGL the picture stays.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: process.env.PW_CHROMIUM } });

const watch = (page: Page) => {
  const bad: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
  page.on('pageerror', (e) => bad.push(e.message));
  return bad;
};
const card = (page: Page) => page.getByRole('tabpanel');

for (const width of [1440, 390]) {
  test(`the 3D saz ${String(width)}: open, choose parts, go back`, async ({ page }) => {
    const bad = watch(page);
    const files: string[] = [];
    page.on('request', (r) => files.push(r.url()));
    await page.addInitScript(() => {
      const w = window as unknown as { frames3d: number };
      w.frames3d = 0;
      const ask = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => { w.frames3d++; return ask(f); };
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ashiq-aletleri/saz');
    await page.waitForLoadState('networkidle');
    await expect(page.getByAltText('Saz — Azərbaycan aşıq sazı')).toBeVisible();
    expect(files.filter((f) => /view3d|\.glb/.test(f))).toEqual([]); // nothing before it is asked for

    await page.getByRole('button', { name: '3D-də bax' }).click();
    const model = page.getByRole('img', { name: /^Sazın 3D modeli/ });
    await expect(model).toBeVisible();
    await expect(page.getByAltText('Saz — Azərbaycan aşıq sazı')).toHaveCount(0);

    // From the list, by keyboard.
    await page.getByRole('tab', { name: 'Qulaqlar' }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(card(page).getByRole('heading')).toHaveText('Qol');
    await expect(model).toHaveAccessibleName(/Qol$/);

    // A number on the model, and the model itself under the bridge.
    await page.getByRole('tab', { name: 'Xərək' }).click();
    await expect(card(page).getByRole('heading')).toHaveText('Xərək');
    await expect(card(page).getByRole('link', { name: /Dərsə keç/ })).toBeVisible();
    const idle = async () => {
      const n = () => page.evaluate(() => (window as unknown as { frames3d: number }).frames3d);
      const a = await n();
      await page.waitForTimeout(400);
      return (await n()) - a;
    };
    await expect.poll(idle, { timeout: 15_000 }).toBe(0); // the camera has come; no frames when idle
    const box = await model.boundingBox();
    if (!box) throw new Error('no model');
    await model.click({ position: { x: box.width * 0.4, y: box.height * 0.3 } }); // the front of the body
    await expect(card(page).getByRole('heading')).toHaveText('Qapaq');

    for (const mark of await page.locator('.saz3d .hs:visible').all()) {
      const m = await mark.boundingBox();
      const b = await model.boundingBox();
      if (!m || !b) throw new Error('no box');
      expect(m.y + m.height / 2).toBeGreaterThan(b.y);
      expect(m.y + m.height / 2).toBeLessThan(b.y + b.height);
    }

    const { violations } = await new AxeBuilder({ page }).include('.anat').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await expect.poll(idle, { timeout: 15_000 }).toBe(0);
    await shot(page, `s8-saz3d-${String(width)}`);
    await page.getByRole('button', { name: '2D-yə qayıt' }).click();
    await expect(page.getByAltText('Saz — Azərbaycan aşıq sazı')).toBeVisible();
    await expect(card(page).getByRole('heading')).toHaveText('Qapaq'); // the choice is kept
    expect(bad).toEqual([]);
  });
}

test('without WebGL the picture stays and the page says why', async ({ page }) => {
  const bad = watch(page);
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/ashiq-aletleri/saz');
  await page.getByRole('button', { name: '3D-də bax' }).click();
  await expect(page.getByText('Bu cihazda 3D açılmır, şəkil göstərilir.')).toBeVisible();
  await expect(page.getByAltText('Saz — Azərbaycan aşıq sazı')).toBeVisible();
  await page.getByRole('tab', { name: 'Çanaq' }).click();
  await expect(card(page).getByRole('heading')).toHaveText('Çanaq');
  expect(bad).toEqual([]);
});
