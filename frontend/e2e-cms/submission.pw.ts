import { expect, test } from '@playwright/test';
import { signIn } from './signIn';

// «Material təqdim et» from a visitor to the editors, with the real check of
// Cloudflare on the server (its test keys). The form in the browser is
// tested in e2e/forms.pw.ts.
test.skip(!process.env.E2E_FORMS, 'needs the network: challenges.cloudflare.com');

test('what a visitor sends waits in «Müraciətlər»; a robot is refused', async ({ browser }) => {
  test.setTimeout(90_000);
  const c = await browser.newContext();
  const page = await c.newPage();
  await page.goto('/haqqinda/teqdim');
  const run = process.env.E2E_RUN ?? 'e2e';
  const send = (over: Record<string, unknown>) =>
    page.request.post('/api/v1/submissions', {
      headers: { Origin: new URL(page.url()).origin },
      data: { name: 'Elçin', email: 'e@example.az', materialType: 'Foto', subject: 'Toy', message: `Babamın arxivi ${run}`, consent: true, website: '', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', ...over },
    });
  expect((await send({ turnstileToken: '' })).status()).toBe(400);
  expect((await send({ consent: false })).status()).toBe(422);
  // The hidden field is filled: answered like a success, kept nowhere.
  expect((await send({ website: 'http://spam', message: `Robot ${run}` })).status()).toBe(202);
  expect((await send({})).status()).toBe(202);

  await signIn(page, 'demo-admin@goyce.local');
  await page.goto('/cms/moderasiya');
  await expect(page.getByText(`Babamın arxivi ${run}`)).toBeVisible();
  await expect(page.getByText(`Robot ${run}`)).toHaveCount(0);
  await c.close();
});
