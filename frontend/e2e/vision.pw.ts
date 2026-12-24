import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The vision mode of mockup S24: every mode keeps the page readable (AA; the
// high contrast AAA), is kept after a reload and never reaches the CMS.
const shot = async (page: Page, name: string) => { if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` }); };
const ROUTES = ['/', '/ashiqlar', '/ashiq/numune-asiq-1', '/hava/goyce-gulu', '/seir/qosma-numune-metn-1', '/kitabxana/asiq-seneti-ve-musiqi-enenesi-numune', '/goyce', '/yer/goyce', '/tedris/mizrab-texnikasi', '/xeberler', '/axtaris?q=g%C3%B6y%C3%A7%C9%99', '/haqqinda/elaqe', '/haqqinda/teqdim', '/haqqinda/missiya', '/ashiq-aletleri', '/gorme-rejimi', '/yoxdur-bele-sehife'];
const MODES: Record<string, object> = {
  contrast: { colour: 'contrast' },
  dark: { colour: 'dark' },
  'red-green': { blind: 'rg' },
  'blue-yellow': { blind: 'by' },
  'dark red-green': { colour: 'dark', blind: 'rg' },
  'dark blue-yellow': { colour: 'dark', blind: 'by' },
  'contrast red-green': { colour: 'contrast', blind: 'rg' },
  'contrast blue-yellow': { colour: 'contrast', blind: 'by' },
};

for (const [mode, v] of Object.entries(MODES)) {
  test(`readable: ${mode}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript((x) => { localStorage.setItem('gorme', x); }, JSON.stringify(v));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const bad: string[] = [];
    for (const path of ROUTES) {
      await page.goto(path);
      await page.locator('.page-loading').first().waitFor({ state: 'detached' }).catch(() => undefined);
      await page.waitForLoadState('networkidle');
      const r = await new AxeBuilder({ page }).withRules([mode.startsWith('contrast') ? 'color-contrast-enhanced' : 'color-contrast']).analyze();
      for (const x of r.violations) for (const n of x.nodes) bad.push(`${path} ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`);
      if (path === '/ashiqlar' || path === '/') await shot(page, `s24-${mode.replace(/ /g, '-')}${path === '/' ? '-home' : ''}`);
    }
    expect(bad).toEqual([]);
  });
}

for (const width of [1440, 1280, 1024, 390, 320]) {
  test(`the largest text fits ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => { localStorage.setItem('gorme', JSON.stringify({ size: 3, space: true, font: true, links: true, focus: true })); });
    for (const path of ROUTES.slice(0, 6)) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const wide = await page.evaluate(() => (document.documentElement.scrollWidth <= window.innerWidth ? [] : Array.from(document.querySelectorAll('body *')).filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).map((e) => `${e.tagName}.${e.className} ${String(Math.round(e.getBoundingClientRect().right))}`).slice(0, 8)));
      expect(wide, path).toEqual([]);
    }
    await page.goto('/ashiqlar');
    await shot(page, `s24-boyuk-${String(width)}`);
  });
}

test('the radio plays on while the visitor reads', async ({ page }) => {
  const sound = (n: number) => ({ id: `m${String(n)}`, slug: `ses-${String(n)}`, title: `Nümunə səs ${String(n)}`, type: 'Konsert', kind: 'audio', durationSec: 5, ashiqs: [], havas: [], files: { audio: { url: `/api/v1/ses-${String(n)}.wav`, durationSec: 5 } } });
  await page.route('**/api/v1/media?kind=audio*', (r) => r.fulfill({ json: { items: [sound(1), sound(2)], nextCursor: null } }));
  // Half a second of silence.
  const wav = Buffer.alloc(44 + 8000);
  wav.write('RIFF', 0); wav.writeUInt32LE(8036, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(8000, 40);
  let asked = 0;
  await page.route('**/api/v1/ses-*.wav', (r) => { asked += 1; return r.fulfill({ contentType: 'audio/wav', body: wav }); });
  await page.goto('/ashiqlar');
  const pill = page.getByRole('button', { name: 'Göyçə radiosu' });
  await expect(pill).toBeVisible();
  expect(asked).toBe(0);
  await pill.click();
  const bar = page.getByRole('region', { name: 'Göyçə radiosu' });
  const first = await bar.getByRole('link').innerText();
  // The next recording starts by itself.
  await expect(bar.getByRole('link')).not.toHaveText(first);
  await page.getByRole('link', { name: 'Havalar', exact: true }).first().click();
  await expect(page).toHaveURL(/havalar$/);
  await expect(bar).toBeVisible();
  await shot(page, 'radio-1440');
  await bar.getByRole('button', { name: 'Radionu bağla' }).click();
  await expect(bar).toHaveCount(0);
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
});

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`the panel ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/ashiqlar');
    await expect(page.locator('h1')).toBeVisible();
    const button = page.getByRole('button', { name: /^Görmə rejimi/ });
    await page.keyboard.press('Alt+a');
    const panel = page.getByRole('dialog', { name: 'Görmə rejimi' });
    await expect(panel).toBeFocused();
    await panel.getByRole('radio', { name: 'daha böyük', exact: true }).check();
    await panel.getByRole('switch', { name: 'Animasiyanı dayandır' }).click();
    await expect(page.locator('html')).toHaveClass('v-size-2 v-still');
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(r.violations.map((x) => `${x.id} ${x.nodes[0]?.target.join(' ') ?? ''}`)).toEqual([]);
    await panel.getByRole('radio', { name: 'adi', exact: true }).check();
    await shot(page, `s24-panel-${String(width)}`);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(button).toBeFocused();
    await page.reload();
    await expect(page.locator('html')).toHaveClass('v-still');
    await page.route('**/api/v1/cms/**', (r) => r.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'x' } } }));
    await page.goto('/cms/login');
    await expect(page.locator('.cms-auth')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/v-/);
    await page.goto('/gorme-rejimi');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hər kəs üçün oxunaqlı');
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/s24-sehife-${String(width)}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Sıfırla' }).click();
    await expect(page.locator('html')).not.toHaveClass(/v-/);
  });
}
