import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Any text will do: the API is stubbed.
const typed = crypto.randomUUID();

// Sign-in after mockup A01: password, then six code boxes. The API is
// stubbed; e2e-cms signs in against the real server.
async function open(page: Page, answer: (body: Record<string, unknown>) => { status: number; json: unknown }) {
  const sent: Record<string, unknown>[] = [];
  let signedIn = false;
  const user = { user: { id: 'u1', email: 'redaktor@example.az', role: 'content_editor', csrfToken: 'x' } };
  await page.route('**/api/v1/cms/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith('/cms/login/start')) return route.fulfill({ json: { next: 'code' } });
    if (p.endsWith('/cms/login')) {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      sent.push(body);
      const a = answer(body);
      signedIn = a.status === 200;
      return route.fulfill({ status: a.status, json: signedIn ? user : a.json });
    }
    if (signedIn && p.endsWith('/cms/session')) return route.fulfill({ json: user });
    return route.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'sign in' } } });
  });
  await page.goto('/cms/login');
  return sent;
}

const wrong = { status: 401, json: { error: { code: 'invalid_credentials', message: 'wrong' } } };
const box = (page: Page, n: number) => page.getByLabel(`Rəqəm ${String(n)}`);

async function firstStep(page: Page) {
  await page.getByLabel('E-poçt').fill('redaktor@example.az');
  await page.getByLabel('Parol').fill(typed);
  await page.getByLabel('Parol').press('Enter');
  await expect(box(page, 1)).toBeFocused();
}

for (const width of [1440, 1024, 768, 390, 320]) {
  test(`sign-in at ${String(width)}px`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-23T09:10:12'));
    await page.setViewportSize({ width, height: width < 768 ? 844 : 720 });
    await open(page, () => wrong);
    for (const step of ['1', '2']) {
      if (step === '2') {
        await firstStep(page);
        await page.keyboard.type('401');
        await expect(page.getByText('Kod 18 saniyəyə yenilənir')).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/login-${step}-${String(width)}.png` });
    }
  });
}

test('the boxes: typing, correcting, arrows, a pasted code', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const sent = await open(page, (b) => (b.code === '654321' ? { status: 200, json: {} } : wrong));
  await firstStep(page);
  await page.keyboard.type('12a3');
  await expect(box(page, 3)).toHaveValue('3');
  await expect(box(page, 4)).toBeFocused();
  await page.keyboard.press('Backspace'); // empty box: takes the previous digit
  await expect(box(page, 3)).toHaveValue('');
  await expect(box(page, 3)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('9'); // over the 1
  await expect(box(page, 1)).toHaveValue('9');
  await expect(box(page, 2)).toHaveValue('2');

  // A wrong code: one message for everything, the boxes empty, focus back.
  await box(page, 3).focus();
  await page.keyboard.type('3456');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('E-poçt, parol və ya kod yanlışdır.');
  await expect(box(page, 1)).toHaveValue('');
  await expect(box(page, 1)).toBeFocused();

  await page.evaluate(() => navigator.clipboard.writeText('654 321'));
  await box(page, 3).focus();
  await page.keyboard.press('Control+v');
  await expect(box(page, 6)).toHaveValue('1');
  await page.getByRole('button', { name: 'Daxil ol' }).click();
  await expect(page).not.toHaveURL(/login/);
  expect(sent.map((b) => b.code)).toEqual(['923456', '654321']);
  expect(sent[1]).toMatchObject({ email: 'redaktor@example.az', password: typed });
});

const key = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
async function firstLogin(page: Page, confirm: { status: number; json: unknown }) {
  await page.route('**/api/v1/cms/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith('/login/start')) return route.fulfill({ json: { next: 'enrol' } });
    if (p.endsWith('/enrol/open')) return route.fulfill({ json: { email: 'redaktor@example.az', secret: key, uri: `otpauth://totp/goycheashig.az:redaktor@example.az?algorithm=SHA1&digits=6&issuer=goycheashig.az&period=30&secret=${key}` } });
    if (p.endsWith('/enrol/confirm')) return route.fulfill(confirm);
    return route.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'sign in' } } });
  });
  await page.goto('/cms/login');
  await page.getByLabel('E-poçt').fill('redaktor@example.az');
  await page.getByLabel('Parol').fill(typed);
  await page.getByRole('button', { name: 'Davam et' }).click();
  await expect(page.getByRole('heading', { name: 'İki mərhələli girişi qoşun' })).toBeFocused();
}
const codes = Array.from({ length: 10 }, (_, i) => `ABCD${'EFGHJKLMNP'.charAt(i)}-2345${String((i % 8) + 2)}`);

for (const width of [1440, 768, 390, 320]) {
  test(`two-factor set-up at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await firstLogin(page, { status: 200, json: { user: { id: 'u1', email: 'redaktor@example.az', role: 'content_editor', csrfToken: 'x' }, recoveryCodes: codes } });
    const check = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/s28-${name}-${String(width)}.png`, fullPage: true });
    };
    // Large enough for a camera, and the key can be read in groups of four.
    const qr = page.getByRole('img', { name: /QR kod/ });
    expect((await qr.boundingBox())?.width).toBeGreaterThanOrEqual(240);
    await expect(page.locator('.cms-fa-key code')).toHaveText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP');
    await expect(page.getByRole('link', { name: 'Telefonda açın' })).toHaveAttribute('href', /^otpauth:\/\/totp\//);
    await check('2fa');
    await box(page, 1).click();
    await page.keyboard.type('123456');
    await page.getByRole('button', { name: 'Təsdiqlə' }).click();
    await expect(page.getByRole('heading', { name: 'Ehtiyat kodlarınız' })).toBeFocused();
    await expect(page.locator('.cms-fa-codes li')).toHaveCount(10);
    await check('kodlar');
    await expect(page.getByRole('button', { name: 'Panelə keç' })).toBeDisabled();
  });
}

test('set-up: a wrong code can be corrected, a late one starts anew', async ({ page }) => {
  await firstLogin(page, wrong);
  const send = async () => {
    await box(page, 1).click();
    await page.keyboard.type('111111');
    await page.getByRole('button', { name: 'Təsdiqlə' }).click();
  };
  await send();
  await expect(page.getByRole('alert')).toContainText('Kod uyğun gəlmədi');
  await expect(box(page, 1)).toBeFocused();
  await page.route('**/enrol/confirm', (r) => r.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'sign in' } } }));
  await send();
  await expect(page.getByRole('heading', { name: 'Redaktor girişi' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Qoşulma vaxtı bitdi');
});

test('«E-poçt və parol» goes back and keeps what was typed', async ({ page }) => {
  await open(page, () => wrong);
  await firstStep(page);
  await page.getByRole('button', { name: 'E-poçt və parol' }).click();
  await expect(page.getByLabel('E-poçt')).toBeFocused();
  await expect(page.getByLabel('E-poçt')).toHaveValue('redaktor@example.az');
});
