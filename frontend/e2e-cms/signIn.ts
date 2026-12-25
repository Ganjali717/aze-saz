import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';

/** «Davam et». The server takes ten sign-in requests a minute from one
 * address; the tests come from one, so they wait like a person would. */
export async function nextStep(page: Page) {
  for (let i = 0; i < 6; i++) {
    const [res] = await Promise.all([page.waitForResponse('**/cms/login/start'), page.getByRole('button', { name: 'Davam et' }).click()]);
    if (res.status() !== 429) return;
    await page.waitForTimeout(12_000);
  }
}

/** Signs in a demo user (api dev users). A TOTP code works once: one sign-in
 * per user within 30 seconds. The step is kept in a file: the next run of
 * the script and a restarted worker are other processes. */
const used = (email: string) => join(tmpdir(), `e2e-cms-step-${email.replace(/\W/g, '-')}`);
export async function signIn(page: Page, email: string) {
  const step = () => Math.floor(Date.now() / 30_000);
  while (existsSync(used(email)) && Number(readFileSync(used(email), 'utf8')) === step()) await page.waitForTimeout(500);
  const out = execFileSync(process.env.E2E_API_BIN ?? 'api', ['dev', 'totp', '--email', email], { encoding: 'utf8' });
  writeFileSync(used(email), String(step()));
  await page.goto('/cms/login');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(process.env.DEV_DEMO_PASSWORD ?? '');
  await nextStep(page);
  // Typed digit by digit: the boxes move on by themselves.
  await expect(page.getByLabel('Rəqəm 1')).toBeFocused();
  await page.keyboard.type(out.trim().slice(0, 6));
  await page.getByRole('button', { name: 'Daxil ol' }).click();
  await expect(page).not.toHaveURL(/login/);
}
