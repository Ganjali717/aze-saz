import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { nextStep } from './signIn';
import { code } from './totp';

// A forgotten password on the real server. In development letters go to the
// log, where this test reads them. The server asks Cloudflare about the
// anti-spam token, so this needs the network like the public form does.
test.skip(!process.env.E2E_FORMS, 'Cloudflare is not reachable');

const lettersTo = (email: string) => readFileSync(process.env.E2E_API_LOG ?? '', 'utf8').split('\n').filter((l) => l.includes('letter (development') && l.includes(`to=${email}`));
const step = () => Math.floor(Date.now() / 30_000);

test('a letter, a new password with the code of the phone, the old one is dead', async ({ browser }) => {
  test.setTimeout(150_000);
  const run = process.env.E2E_RUN ?? '';
  const email = `nigar-${run}@example.az`;
  const [pw, pw2] = [`uzun-parol-${run}-1`, `tamam-yeni-parol-${run}`];
  execFileSync(process.env.E2E_API_BIN ?? 'api', ['user', 'create', '--email', email, '--role', 'content_editor'], { input: `${pw}\n${pw}\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const context = await browser.newContext({ extraHTTPHeaders: { 'CF-Connecting-IP': '198.51.100.21' } });
  const page = await context.newPage();
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.turnstile = { render: (el, o) => { setTimeout(() => o.callback('XXXX.DUMMY.TOKEN.XXXX'), 50); return 'w'; }, remove: () => {} };" }));
  const enter = async (c: string) => { await page.getByLabel('Rəqəm 1').click(); await page.keyboard.type(c); };
  const signIn = async (p: Page, password: string) => {
    await p.goto('/cms/login');
    await p.locator('input[name=email]').fill(email);
    await p.locator('input[name=password]').fill(password);
    await nextStep(p);
  };
  await signIn(page, pw);
  const secret = await page.locator('.cms-fa-key code').innerText();
  const spent = step();
  await enter(code(secret));
  await page.getByRole('button', { name: 'Təsdiqlə' }).click();
  await expect(page.locator('.cms-fa-codes li')).toHaveCount(10);
  const recovery = await page.locator('.cms-fa-codes li').first().innerText();
  await context.clearCookies();
  await context.setExtraHTTPHeaders({ 'CF-Connecting-IP': '198.51.100.22' });

  // An unknown address and a known one get the same answer; one letter goes.
  const ask = async (address: string) => {
    await page.goto('/cms/login');
    await page.getByRole('link', { name: 'Şifrəni unutmusunuz?' }).click();
    // Both pages have «E-poçt»: the new one first.
    await expect(page.getByRole('heading', { name: 'Şifrəni unutmusunuz?' })).toBeVisible();
    await page.getByLabel('E-poçt').fill(address);
    // The server asks Cloudflare first, which takes seconds on some networks.
    const answer = page.waitForResponse('**/api/v1/cms/reset/request', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Keçid göndər' }).click();
    expect((await answer).status()).toBe(202);
    await expect(page.getByText('Əgər bu ünvan qeydiyyatdadırsa, keçid göndərildi.')).toBeVisible();
  };
  await ask(`yox-${run}@example.az`);
  await ask(email);
  await expect.poll(() => lettersTo(email).length).toBe(1);
  expect(lettersTo(`yox-${run}@example.az`)).toEqual([]);
  const token = /\/cms\/reset#([\w-]{43})/.exec(lettersTo(email)[0] ?? '')?.[1] ?? '';

  await page.goto('about:blank');
  await page.goto(`/cms/reset#${token}`);
  await page.getByLabel(/^Parol/).fill(pw2);
  await enter('000000');
  await page.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.getByRole('alert')).toContainText('Kod uyğun gəlmədi');
  while (step() === spent) await page.waitForTimeout(500);
  await enter(code(secret));
  await page.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.getByRole('heading', { name: 'Yeni parol yadda saxlanıldı' })).toBeVisible();
  await expect.poll(() => lettersTo(email).length).toBe(2);

  await page.goto('about:blank');
  await page.goto(`/cms/reset#${token}`);
  await expect(page.getByRole('heading', { name: 'Keçid işləmir' })).toBeVisible();

  await context.setExtraHTTPHeaders({ 'CF-Connecting-IP': '198.51.100.23' });
  for (const [password, works] of [[pw, false], [pw2, true]] as const) {
    await signIn(page, password);
    await page.getByRole('button', { name: 'Ehtiyat kodundan istifadə et' }).click();
    await page.getByLabel('Ehtiyat kodu').fill(recovery);
    await page.getByRole('button', { name: 'Daxil ol' }).click();
    if (works) await expect(page).not.toHaveURL(/login/);
    else await expect(page.getByRole('alert')).toHaveText('E-poçt, parol və ya kod yanlışdır.');
  }
  await context.close();
});
