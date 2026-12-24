import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { shot } from './cmsRows';

// «Aşıq geyimi» (Ganjali 24.12): pictures at once, the 3D models on demand.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: process.env.PW_CHROMIUM } });

for (const width of [1440, 390]) {
  test(`the dress of the ashiq ${String(width)}: pieces, the saz in hand, 3D`, async ({ page }) => {
    test.setTimeout(120_000); // WebGL without a graphics card
    const bad: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
    page.on('pageerror', (e) => bad.push(e.message));
    const files: string[] = [];
    page.on('request', (r) => files.push(r.url()));
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ashiq-geyimi');
    await page.waitForLoadState('networkidle');
    const dress = page.getByRole('region', { name: 'Aşıq geyimi' });
    const card = dress.getByRole('tabpanel');
    await dress.scrollIntoViewIfNeeded();
    await expect(dress.getByRole('tab')).toHaveText([/Papaq/, /Köynək/, /Kəmər/, /Şalvar/, /Çəkmə/]);

    // By keyboard, from the last piece round to the first.
    await dress.getByRole('tab', { name: 'Papaq' }).focus();
    await page.keyboard.press('ArrowUp');
    await expect(card.getByRole('heading')).toHaveText('Çəkmə');

    // With the saz: another picture and one more piece.
    await dress.getByRole('button', { name: 'Sazla' }).click();
    await expect(dress.getByAltText('Aşıq geyimində, əlində saz')).toBeVisible();
    await expect(card.getByRole('heading')).toHaveText('Saz');
    await expect(card.getByRole('link', { name: /Saz haqqında/ })).toHaveAttribute('href', '/ashiq-aletleri/saz');
    await shot(page, `s15-geyim-sekil-${String(width)}`, dress);
    expect(files.filter((f) => /view3d|\.glb/.test(f))).toEqual([]);

    // The model that is shown is the only one that has loaded.
    await dress.getByRole('button', { name: '3D-də bax' }).click();
    const model = dress.getByRole('img', { name: /^Aşıq geyiminin 3D modeli/ });
    await expect(model).toBeVisible({ timeout: 15_000 });
    expect(files.filter((f) => f.includes('.glb')).map((f) => f.replace(/.*\/(.+)-[^-]+\.glb$/, '$1'))).toEqual(['geyim-sazla']);
    await dress.getByRole('tab', { name: 'Papaq' }).click();
    await expect(model).toHaveAccessibleName(/Papaq$/);

    // The other pose while in 3D stays in 3D.
    await dress.getByRole('button', { name: 'Geyim', exact: true }).click();
    await expect(dress.getByRole('tab')).toHaveCount(5);
    await expect(model).toBeVisible({ timeout: 15_000 });
    await expect(card.getByRole('heading')).toHaveText('Papaq');
    await dress.getByRole('tab', { name: 'Kəmər' }).click();
    await page.waitForTimeout(1800);
    const { violations } = await new AxeBuilder({ page }).include('.dress').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await shot(page, `s15-geyim-3d-${String(width)}`, dress);
    await dress.getByRole('button', { name: '2D-yə qayıt' }).click();
    await expect(dress.getByAltText(/^Aşıq geyimi — papaq/)).toBeVisible();
    expect(bad).toEqual([]);
  });
}

for (const width of [1440, 390]) {
  test(`/goyce/muhit ${String(width)}: one card leads to the dress, the dress itself is not there`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/goyce/muhit');
    const card = page.locator('main article').filter({ has: page.getByRole('link', { name: 'Aşıq geyimi', exact: true }) });
    await expect(card).toHaveCount(1);
    await expect(page.locator('.dress, .anat')).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    await card.scrollIntoViewIfNeeded();
    await shot(page, `s20-muhit-${String(width)}`);
    await card.getByRole('link').click();
    await expect(page).toHaveURL(/\/ashiq-geyimi$/);
    await expect(page.getByRole('region', { name: 'Aşıq geyimi' }).getByRole('tab')).toHaveCount(5);
  });
}
