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
    await expect(page.locator('.anat').getByText('3D modelin müəllifi: Ganjali İmanov')).toBeVisible();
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

    // The camera flies to the chosen part: the numbers are measured at rest.
    await expect.poll(idle, { timeout: 15_000 }).toBe(0);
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
    await shot(page, `s17-saz-${String(width)}`);
    await page.getByRole('button', { name: '2D-yə qayıt' }).click();
    await expect(page.getByAltText('Saz — Azərbaycan aşıq sazı')).toBeVisible();
    await expect(card(page).getByRole('heading')).toHaveText('Qapaq'); // the choice is kept
    expect(bad).toEqual([]);
  });
}

/** Remembers every AudioContext and how many sounds were started. */
const listen = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { sound: { all: AudioContext[]; starts: number } };
  w.sound = { all: [], starts: 0 };
  const Real = window.AudioContext;
  window.AudioContext = class extends Real { constructor(o?: AudioContextOptions) { super(o); w.sound.all.push(this); } };
  // eslint-disable-next-line @typescript-eslint/unbound-method -- the proxy calls it on its own node
  AudioBufferSourceNode.prototype.start = new Proxy(AudioBufferSourceNode.prototype.start, { apply: (f, self, a) => { w.sound.starts++; Reflect.apply(f, self, a); } });
});
const sound = (page: Page) => page.evaluate(() => { const s = (window as unknown as { sound: { all: AudioContext[]; starts: number } }).sound; return { states: s.all.map((x) => x.state), starts: s.starts }; });

const openSaz = async (page: Page, width: number, height = 900) => {
  test.setTimeout(150_000); // WebGL without a graphics card
  await page.setViewportSize({ width, height });
  await page.goto('/ashiq-aletleri/saz');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: '3D-də bax' }).click();
  await expect(page.getByRole('img', { name: /^Sazın 3D modeli/ })).toBeVisible();
  await page.waitForTimeout(1100);
};
/** What the model shows now, as a small picture. */
const look = async (page: Page) => (await page.locator('.saz-view canvas').screenshot()).toString('base64');

for (const width of [1440, 390]) {
  test(`the studio ${String(width)}: buttons, views, light, the whole screen`, async ({ page }) => {
    const bad = watch(page);
    await openSaz(page, width);
    let was = await look(page);
    const changes = async (act: () => Promise<void>, what: string) => {
      await act();
      await page.waitForTimeout(1100);
      const now = await look(page);
      expect(now === was, what).toBe(false);
      was = now;
    };
    const press = (name: string) => () => page.getByRole('button', { name, exact: true }).click();
    for (const b of ['Sağa çevir', 'Yaxınlaşdır', 'Uzaqlaşdır', 'Yan', 'Arxa', 'Qol yaxından', 'Çanaq yaxından', 'Ön', 'Gündüz']) await changes(press(b), b);
    await expect(page.getByRole('button', { name: 'Axşam' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('group', { name: 'Saz: oxlarla çevrilir' }).focus();
    for (const k of ['ArrowLeft', 'ArrowUp', 'Shift+ArrowRight', '+', '-']) await changes(() => page.keyboard.press(k), k);
    await page.getByRole('button', { name: 'Axşam' }).click();
    await page.getByRole('button', { name: 'Sıfırla' }).click();

    const full = page.getByRole('button', { name: 'Böyük ekran' });
    await full.click();
    const studio = page.getByRole('dialog', { name: 'Üçölçülü saz' });
    await expect(studio).toBeVisible();
    expect(await page.evaluate(() => document.fullscreenElement?.className ?? '')).toContain('saz-studio');
    const box = await studio.boundingBox();
    expect([box?.x, box?.y, box?.width]).toEqual([0, 0, width]);
    await studio.getByRole('tab', { name: 'Çanaq' }).click();
    await expect(studio.getByRole('tabpanel').getByRole('heading')).toHaveText('Çanaq');
    await page.waitForTimeout(1200);
    const { violations } = await new AxeBuilder({ page }).include('.saz-studio').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).join()}`)).toEqual([]);
    await shot(page, `s17-saz-ekran-${String(width)}`);
    await studio.getByRole('button', { name: 'Hissələr' }).click();
    await expect(studio.getByRole('tab')).toHaveCount(0);
    await studio.getByRole('button', { name: 'Bağla', exact: true }).click();
    await expect(studio).toHaveCount(0);
    await expect(full).toBeFocused();
    expect(bad).toEqual([]);
  });

  test(`the strings ${String(width)}: touch, swipe, frets, keyboard`, async ({ page }) => {
    const bad = watch(page);
    const files: string[] = [];
    page.on('request', (r) => files.push(r.url()));
    await listen(page);
    await openSaz(page, width);
    expect(files.filter((f) => /synth/.test(f)), 'the sound loads when it is asked for').toEqual([]);
    expect((await sound(page)).states).toEqual([]);
    await page.getByRole('button', { name: 'Çal', exact: true }).click();
    const play = page.getByRole('region', { name: 'Çal' });
    await expect(play).toBeVisible();
    await expect(play.getByText('redaksiya ilə dəqiqləşdiriləcək')).toBeVisible();
    await page.waitForTimeout(1100);
    expect((await sound(page)).states).toEqual(['running']);

    // The front of the strings is in the middle: PLAYED view, 3.9 high, 15.5 away.
    const canvas = page.locator('.saz-view canvas');
    await canvas.evaluate((e) => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); }); // not under the header
    const b = await canvas.boundingBox();
    if (!b) throw new Error('no canvas');
    const far = 15.5 * Math.max(1, 0.6 / (b.width / b.height));
    const unit = b.height / (2 * Math.tan(Math.PI / 12) * far);
    const at = (x: number, y: number) => [b.x + b.width / 2 + x * unit, b.y + b.height / 2 - (y - 3.9) * unit] as const;
    const said = page.locator('.saz-studio > [role=status]');
    await page.mouse.click(...at(0, 2.2));
    await expect(said).toHaveText(/^2-ci sim, açıq sim, /);
    expect((await sound(page)).starts).toBe(1);
    await page.mouse.click(...at(0, 6.8)); // between the second and the third fret
    await expect(said).toHaveText(/^2-ci sim, 3 nömrəli pərdə, /);
    // Over all of them, without turning the model.
    const [x1, y1] = at(-0.3, 2);
    const [x2] = at(0.35, 2);
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y1, { steps: 12 });
    await page.mouse.up();
    await expect(said).toHaveText(/^1-ci sim, /);
    expect((await sound(page)).starts).toBeGreaterThanOrEqual(5);

    await play.getByRole('button', { name: '5 nömrəli pərdə', exact: true }).click();
    await expect(said).toHaveText('1-ci sim, 5 nömrəli pərdə, re');
    await play.getByRole('button', { name: '0: açıq sim' }).click();
    await expect(said).toHaveText('1-ci sim, açıq sim, lya');

    const before = (await sound(page)).starts;
    await page.keyboard.down('3');
    await expect(said).toHaveText('1-ci sim, 3 nömrəli pərdə, do');
    await page.keyboard.press('Space');
    await expect.poll(async () => (await sound(page)).starts).toBe(before + 4); // the fret and three courses
    await page.keyboard.up('3');
    await page.keyboard.press('q');
    await expect(said).toHaveText('1-ci sim, 10 nömrəli pərdə, sol');
    await play.getByRole('button', { name: 'Misri' }).click();
    await play.getByRole('button', { name: '3-cü sim', exact: true }).click();
    await expect(said).toHaveText('3-cü sim, açıq sim, lya');
    await page.getByRole('button', { name: 'Böyük ekran' }).click();
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Hissələr' }).click();
    await page.waitForTimeout(400);
    await shot(page, `s17-saz-cal-${String(width)}`);
    await page.getByRole('button', { name: 'Bağla', exact: true }).click();
    await play.getByRole('button', { name: 'Səsi bağla' }).click();
    await expect(play.getByRole('button', { name: 'Səsi bağla' })).toHaveAttribute('aria-pressed', 'true');
    const { violations } = await new AxeBuilder({ page }).include('.saz-studio').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).join()}`)).toEqual([]);
    // Back to the picture: nothing is left sounding.
    await page.getByRole('button', { name: '2D-yə qayıt' }).click();
    await expect.poll(async () => (await sound(page)).states).toEqual(['closed']);
    expect(bad).toEqual([]);
  });
}

test('where the browser has no full screen a layer takes its place', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(document, 'fullscreenEnabled', { get: () => false }); });
  await openSaz(page, 390, 800);
  await page.getByRole('button', { name: 'Böyük ekran' }).click();
  const studio = page.getByRole('dialog', { name: 'Üçölçülü saz' });
  await expect(studio).toHaveClass(/layer/);
  await expect(studio.getByText('Telefonu yan çevirsəniz')).toBeVisible();
  expect(await studio.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 800 });
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('.saz-studio')))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(studio).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Böyük ekran' })).toBeFocused();
});

test('it turns by itself only when asked, and never where nothing may move', async ({ page }) => {
  await openSaz(page, 1440);
  const a = await look(page);
  await page.waitForTimeout(500);
  expect(await look(page)).toBe(a);
  await page.getByRole('button', { name: 'Özü fırlansın' }).click();
  await page.waitForTimeout(500);
  const b = await look(page);
  await page.waitForTimeout(500);
  expect((await look(page)) === b).toBe(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSaz(page, 1440);
  await expect(page.getByRole('button', { name: 'Özü fırlansın' })).toHaveCount(0);
});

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
