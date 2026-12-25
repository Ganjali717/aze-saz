import { expect, test, type Page } from '@playwright/test';
import { axe, shot } from './cmsRows';

// «Şifrəni unutmusunuz?» (Ganjali 25.12) with a stubbed API; e2e-cms goes the
// whole way with the letter of the real server.
const widget = "window.turnstile = { render: (el, o) => { el.textContent = 'ok'; setTimeout(() => o.callback('ok'), 50); return 'w'; }, remove: () => {} };";
async function open(page: Page, answers: Partial<Record<string, { status: number; json: unknown }>>, path: string) {
  const sent: [string, unknown][] = [];
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: widget }));
  await page.route('**/api/v1/config', (r) => r.fulfill(answers.config ?? { status: 200, json: { turnstileSiteKey: 'k', passwordReset: true } }));
  await page.route('**/api/v1/cms/**', (r) => {
    const p = new URL(r.request().url()).pathname.replace(/^.*\/cms\//, '');
    if (r.request().method() === 'POST') sent.push([p, r.request().postDataJSON()]);
    return r.fulfill(answers[p] ?? { status: 401, json: { error: { code: 'unauthorized', message: 'sign in' } } });
  });
  await page.goto(path);
  return sent;
}
const fits = async (page: Page) => { expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0); };

// Any long text: nothing here is a real password.
const typed = 'ab '.repeat(6).trim();

for (const width of [1440, 390, 320]) {
  test(`a forgotten password at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const sent = await open(page, {
      'reset/request': { status: 202, json: { status: 'accepted' } },
      'reset/open': { status: 200, json: { email: 'redaktor@example.az', code: true } },
      'reset/use': { status: 200, json: { next: 'login' } },
    }, '/cms/login');
    await page.getByRole('link', { name: 'Şifrəni unutmusunuz?' }).click();
    // Both pages have «E-poçt»: the new one first.
    await expect(page.getByRole('heading', { name: 'Şifrəni unutmusunuz?' })).toBeVisible();
    await page.getByLabel('E-poçt').fill('kimse@example.az');
    await expect(page.getByRole('button', { name: 'Keçid göndər' })).toBeEnabled();
    await axe(page);
    await fits(page);
    await shot(page, `s29-unutdum-${String(width)}`);
    await page.getByRole('button', { name: 'Keçid göndər' }).click();
    await expect(page.getByText('Əgər bu ünvan qeydiyyatdadırsa, keçid göndərildi.')).toBeVisible();
    expect(sent.at(-1)).toEqual(['reset/request', { email: 'kimse@example.az', turnstileToken: 'ok' }]);

    await page.goto('about:blank');
    await page.goto('/cms/reset#acar');
    await page.getByLabel(/^Parol/).fill(typed);
    await axe(page);
    await fits(page);
    await shot(page, `s29-yeni-parol-${String(width)}`);
    await page.getByLabel('Rəqəm 1').click();
    await page.keyboard.type('123456');
    await page.getByRole('button', { name: 'Yadda saxla' }).click();
    await expect(page.getByRole('heading', { name: 'Yeni parol yadda saxlanıldı' })).toBeVisible();
    expect(sent.at(-1)).toEqual(['reset/use', { token: 'acar', password: typed, code: '123456' }]);
    expect(page.url()).not.toContain('#');
  });
}

test('without mail the page says whom to ask', async ({ page }) => {
  await open(page, { config: { status: 200, json: { turnstileSiteKey: 'k', passwordReset: false } } }, '/cms/forgot');
  await expect(page.getByText(/Baş administratora müraciət edin/)).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);
  await axe(page);
});

test('a dead link, a wrong code, and an account without an authenticator', async ({ page }) => {
  await open(page, { 'reset/open': { status: 422, json: { error: { code: 'invalid', message: 'this link does not work any more' } } } }, '/cms/reset#kohne');
  await expect(page.getByRole('heading', { name: 'Keçid işləmir' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Yeni keçid istə' })).toHaveAttribute('href', '/cms/forgot');
  await axe(page);

  await page.unrouteAll();
  await page.goto('about:blank');
  await open(page, { 'reset/open': { status: 200, json: { email: 'a@example.az', code: true } }, 'reset/use': { status: 401, json: { error: { code: 'invalid_credentials', message: 'x' } } } }, '/cms/reset#acar');
  await page.getByLabel(/^Parol/).fill(typed);
  await page.getByRole('button', { name: 'Ehtiyat kodundan istifadə et' }).click();
  await page.getByLabel('Ehtiyat kodu').fill('ABCDE-23456');
  await page.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.getByRole('alert')).toContainText('Kod uyğun gəlmədi');

  await page.unrouteAll();
  await page.goto('about:blank');
  await open(page, {
    'reset/open': { status: 200, json: { email: 'a@example.az', code: false } }, 'reset/use': { status: 200, json: { next: 'enrol' } },
    'enrol/open': { status: 200, json: { email: 'a@example.az', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' } },
  }, '/cms/reset#acar');
  await expect(page.getByLabel('Rəqəm 1')).toHaveCount(0);
  await page.getByLabel(/^Parol/).fill(typed);
  await page.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.getByRole('heading', { name: 'İki mərhələli girişi qoşun' })).toBeVisible();
});
