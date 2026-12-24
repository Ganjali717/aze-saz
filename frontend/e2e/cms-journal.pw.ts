import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { stub } from './cmsStub';

for (const width of [1440, 390]) {
  test(`journal, trash, SEO, settings ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await stub(page);
    const done = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await axe(page);
      await page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); });
      await shot(page, `c8-${name}-${String(width)}`);
    };
    await page.goto('/cms/audit');
    await expect(page.getByText('× 2')).toBeVisible(); // two autosaves, one line
    await page.getByRole('button', { name: /^fərqi gör: «Aşıq Nümunə»/ }).click();
    await expect(page.locator('del').first()).toHaveText(/beş/);
    // Not the newest state: it can be brought back.
    await page.getByRole('button', { name: 'Bu versiyaya qaytar' }).click();
    const sent = page.waitForRequest((r) => r.url().endsWith('/items/ashiq/ashiq-1/versions/2/restore'));
    await page.getByRole('button', { name: 'Bəli' }).click();
    await sent;
    await done('audit');
    const asked = page.waitForRequest((r) => r.url().includes('/cms/audit?') && r.url().includes('group=team') && r.url().includes('actor=ramil'));
    await page.getByRole('button', { name: 'İstifadəçi' }).click();
    await page.getByRole('menuitemradio', { name: 'Ramil H.' }).click();
    await page.getByRole('button', { name: 'Əməliyyat' }).click();
    await page.getByRole('menuitemradio', { name: 'Giriş və komanda' }).click();
    await asked;

    await page.goto('/cms/zibil');
    await expect(page.getByText('29 gün qalıb')).toBeVisible();
    await done('zibil');
    await page.goto('/cms/seo');
    await expect(page.getByText('ünvan dəyişdi')).toBeVisible();
    await done('seo');

    await page.goto('/cms/ayarlar');
    await expect(page.getByRole('link', { name: 'Nümunə hava' })).toBeVisible(); // a name, not an id
    await expect(page.getByRole('button', { name: 'Yadda saxla' })).toBeDisabled();
    await done('ayarlar');
    const saz = page.getByRole('region', { name: '3D sazın kökləri' });
    await saz.scrollIntoViewIfNeeded();
    await saz.screenshot({ path: `${process.env.SHOTS_DIR ?? 'test-results'}/s17-ayarlar-saz-${String(width)}.png` });
    await saz.getByRole('group', { name: 'Ayaq' }).getByLabel('3-cü sim').fill('-9');
    await saz.getByRole('group', { name: 'Ayaq' }).getByLabel('Redaksiya təsdiqləyib').check();
    await page.getByLabel('Şüar').fill('Söz və saz');
    const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/settings/site'));
    await page.getByRole('button', { name: 'Yadda saxla' }).click();
    const body = (await put).postDataJSON() as { general: { slogan: string }; saz: { tunings: object[] } };
    expect(body.general.slogan).toBe('Söz və saz');
    expect(body.saz.tunings[0]).toEqual({ name: 'Ayaq', steps: [0, -5, -9], confirmed: true });
  });
}
