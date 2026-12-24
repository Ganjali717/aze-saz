import { expect, test } from '@playwright/test';
import { PRESETS } from '../src/features/cms/site/themeModel';
import { auditContrast } from './contrastAudit';

// The ready palettes of «Görünüş və rənglər» on the site: the server checks
// pairs of colours, this looks at every link, button and field in every state.
const PATHS = ['/', '/ashiqlar', '/ashiq/numune-asiq-1', '/hava/goyce-gulu', '/seir/qosma-numune-metn-1', '/kitabxana', '/media', '/goyce', '/yer/goyce', '/tedris/mizrab-texnikasi', '/xeberler', '/axtaris?q=g%C3%B6y%C3%A7%C9%99', '/ashiq-aletleri/saz', '/haqqinda/missiya', '/haqqinda/teqdim', '/gorme-rejimi', '/yoxdur-bele-sehife'];

for (const p of PRESETS.filter((x) => Object.keys(x.colors).length > 0)) {
  test(`theme ${p.id}: everything can be read`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const css = `:root{${Object.entries(p.colors).map(([k, v]) => `--${k}:${v}`).join(';')}}`;
    // As the server does: a stylesheet of its own after the built-in ones.
    await page.route('**/theme-under-test.css', (r) => r.fulfill({ contentType: 'text/css', body: css }));
    for (const path of PATHS) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => new Promise<void>((done) => {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = '/theme-under-test.css';
        l.onload = () => { done(); };
        document.head.append(l);
      }));
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--night').trim())).toBe(p.colors.night);
      const found = await auditContrast(page, path);
      expect.soft(found, `${p.id} ${path}`).toEqual([]);
    }
  });
}
