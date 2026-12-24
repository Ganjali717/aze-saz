import { expect, test } from '@playwright/test';

// The key of the server's environment (TURNSTILE_SITEKEY of scripts/e2e-cms.sh)
// reaches the widget of a build that knows no key. Cloudflare's script is
// replaced: the network of CI is not what is tested.
test('the site key comes from the environment of the server', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.turnstile = { render: (el, o) => { el.textContent = o.sitekey; return 'w'; }, remove: () => {} };" }));
  await page.goto('/haqqinda/elaqe');
  await expect(page.locator('.turnstile')).toHaveText('1x00000000000000000000AA');
});
