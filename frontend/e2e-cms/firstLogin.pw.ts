import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { nextStep, signIn } from './signIn';
import { code } from './totp';

// 24.12 an editor could not sign in: the key was typed by hand from a
// terminal. Now the account is made in the terminal and the authenticator is
// set up in the browser. The whole way, on the real server.
const enter = async (page: Page, c: string) => { await page.getByLabel('Rəqəm 1').click(); await page.keyboard.type(c); };
const password = async (page: Page, email: string, pw: string) => {
  await page.goto('/cms/login');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(pw);
  await nextStep(page);
};
/** Everybody signs in from an address of their own: ten requests a minute
 * are allowed from each. */
const from = (n: number) => ({ extraHTTPHeaders: { 'CF-Connecting-IP': `198.51.100.${String(n)}` } });
const step = () => Math.floor(Date.now() / 30_000);

test('the first sign-in: app, recovery codes, a lost phone, a reset by the admin', async ({ browser }) => {
  test.setTimeout(150_000);
  const run = process.env.E2E_RUN ?? '';
  const email = `aysel-${run}@example.az`;
  const pw = `uzun-parol-${run}-9`;
  const out = execFileSync(process.env.E2E_API_BIN ?? 'api', ['user', 'create', '--email', email, '--role', 'content_editor'], { input: `${pw}\n${pw}\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  expect(out).toContain('/cms/login');
  expect(out).not.toMatch(/otpauth|secret|[A-Z2-7]{16}/);

  const context = await browser.newContext(from(1));
  const page = await context.newPage();
  await password(page, email, pw);
  await expect(page.getByRole('heading', { name: 'İki mərhələli girişi qoşun' })).toBeVisible();
  await expect(page.getByRole('img', { name: /QR kod/ })).toBeVisible();
  const secret = (await page.locator('.cms-fa-key code').innerText()).replace(/\s/g, '');
  expect(await page.getByRole('link', { name: 'Telefonda açın' }).getAttribute('href')).toContain(`secret=${secret}`);

  // Nothing of the CMS before the code: neither a page nor the API.
  const other = await context.newPage();
  await other.goto('/cms/panel');
  await expect(other).toHaveURL(/login/);
  expect((await other.request.get('/api/v1/cms/items')).status()).toBe(401);
  await other.close();

  await enter(page, '000000');
  await page.getByRole('button', { name: 'Təsdiqlə' }).click();
  await expect(page.getByRole('alert')).toContainText('Kod uyğun gəlmədi');
  const spent = step();
  const first = code(secret);
  await enter(page, first);
  await page.getByRole('button', { name: 'Təsdiqlə' }).click();
  await expect(page.getByRole('heading', { name: 'Ehtiyat kodlarınız' })).toBeVisible();
  const codes = await page.locator('.cms-fa-codes li').allInnerTexts();
  expect(new Set(codes).size).toBe(10);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Yüklə' }).click()]);
  expect(readFileSync(await file.path(), 'utf8')).toContain(codes[9] ?? '?');
  await expect(page.getByRole('button', { name: 'Panelə keç' })).toBeDisabled();
  await page.getByLabel('Kodları saxladım').check();
  await page.getByRole('button', { name: 'Panelə keç' }).click();
  await expect(page).toHaveURL(/\/cms(\/panel)?$/);
  await page.goto('/cms/profil');
  await expect(page.getByText('Qalan ehtiyat kodları: 10')).toBeVisible();

  // The same code a second time, then the next one.
  const again = await (await browser.newContext(from(2))).newPage();
  await password(again, email, pw);
  await expect(again.getByRole('heading', { name: 'Təsdiq kodu' })).toBeVisible();
  await enter(again, first);
  await again.getByRole('button', { name: 'Daxil ol' }).click();
  await expect(again.getByRole('alert')).toHaveText('E-poçt, parol və ya kod yanlışdır.');
  while (step() === spent) await again.waitForTimeout(500);
  await enter(again, code(secret));
  await again.getByRole('button', { name: 'Daxil ol' }).click();
  await expect(again).not.toHaveURL(/login/);
  await again.context().close();

  // The phone is lost: a recovery code, good once.
  await context.clearCookies();
  await context.setExtraHTTPHeaders(from(3).extraHTTPHeaders);
  for (const works of [true, false]) {
    await password(page, email, pw);
    await page.getByRole('button', { name: 'Ehtiyat kodundan istifadə et' }).click();
    await page.getByLabel('Ehtiyat kodu').fill((codes[0] ?? '').toLowerCase().replace('-', ' '));
    await page.getByRole('button', { name: 'Daxil ol' }).click();
    if (works) await expect(page).not.toHaveURL(/login/);
    else await expect(page.getByRole('alert')).toHaveText('E-poçt, parol və ya kod yanlışdır.');
    if (works) await context.clearCookies();
  }

  // The admin resets: the old phone and codes are worth nothing.
  const admin = await browser.newPage();
  await signIn(admin, 'demo-admin@goyce.local');
  await admin.goto('/cms/istifadeci?olcu=100');
  await admin.getByRole('row', { name: new RegExp(email) }).getByRole('button').click();
  await admin.getByRole('menuitem', { name: /2FA sıfırla/ }).click();
  await admin.getByRole('button', { name: 'Bəli' }).click();
  await expect(admin.getByRole('row', { name: new RegExp(email) }).getByText('2FA qoşulmayıb')).toBeVisible();
  await context.setExtraHTTPHeaders(from(4).extraHTTPHeaders);
  await password(page, email, pw);
  await expect(page.getByRole('heading', { name: 'İki mərhələli girişi qoşun' })).toBeVisible();
  const next = (await page.locator('.cms-fa-key code').innerText()).replace(/\s/g, '');
  expect(next).not.toBe(secret);
  await enter(page, code(next));
  await page.getByRole('button', { name: 'Təsdiqlə' }).click();
  await expect(page.getByRole('heading', { name: 'Ehtiyat kodlarınız' })).toBeVisible();
  await context.close();
  await admin.close();
});
