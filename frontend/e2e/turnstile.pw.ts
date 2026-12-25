// The check of the public forms: its key comes from the server at run time, so
// one image serves staging and production (Ganjali 24.12).
import { expect, test, type Page } from '@playwright/test';

const SCRIPT = 'https://challenges.cloudflare.com/**';
// Instead of Cloudflare's script: it shows the key it was given and passes.
const widget = `window.turnstile = {
  render: (el, o) => { el.textContent = 'widget ' + o.sitekey; el.dataset.lang = o.language; setTimeout(() => o.callback('token-1'), 50); return 'w1'; },
  remove: () => {},
};`;
const open = async (page: Page, key: string | null) => {
  let asked = 0;
  await page.route(SCRIPT, (r) => { asked++; return r.fulfill({ contentType: 'text/javascript', body: widget }); });
  await page.route('**/api/v1/config', (r) => (key === null ? r.fulfill({ status: 500, json: { error: { code: 'internal', message: 'x' } } }) : r.fulfill({ json: { turnstileSiteKey: key } })));
  await page.goto('/haqqinda/elaqe');
  await expect(page.locator('form .turnstile')).toBeAttached();
  return () => asked;
};

test('with a key the widget stands in the form and lets it be sent', async ({ page }) => {
  await open(page, '0x4AAAAAAA_test-Key');
  await expect(page.locator('.turnstile')).toHaveText('widget 0x4AAAAAAA_test-Key');
  await page.route('**/api/v1/contact', (r) => r.fulfill({ status: 202, json: { status: 'received' } }));
  const send = page.locator('form:has(.turnstile) button.btn');
  await expect(send).toBeEnabled();
  // In the language of the site (QA #246).
  await expect(page.locator('.turnstile')).toHaveAttribute('data-lang', 'az');
  await page.locator('.lang').getByRole('button', { name: 'RU', exact: true }).click();
  await expect(page.locator('.turnstile')).toHaveAttribute('data-lang', 'ru');
});

for (const [name, key] of [['no key', ''], ['no answer', null]] as const) {
  test(`${name}: the form is there, Cloudflare is not asked`, async ({ page }) => {
    const asked = await open(page, key);
    await page.waitForTimeout(1500); // time enough for the script, were it asked for
    await expect(page.locator('.turnstile')).toBeEmpty();
    expect(asked()).toBe(0);
  });
}
