import { execFileSync } from 'node:child_process';
import { expect, type Page } from '@playwright/test';

/** Signs in a demo user (api dev users). A TOTP code works once: one sign-in
 * per user within 30 seconds. */
const lastStep = new Map<string, number>();
export async function signIn(page: Page, email: string) {
  const step = () => Math.floor(Date.now() / 30_000);
  while (lastStep.get(email) === step()) await page.waitForTimeout(500);
  const out = execFileSync(process.env.E2E_API_BIN ?? 'api', ['dev', 'totp', '--email', email], { encoding: 'utf8' });
  lastStep.set(email, step());
  await page.goto('/cms/login');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(process.env.DEV_DEMO_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Davam et' }).click();
  // Typed digit by digit: the boxes move on by themselves.
  await expect(page.getByLabel('Rəqəm 1')).toBeFocused();
  await page.keyboard.type(out.trim().slice(0, 6));
  await page.getByRole('button', { name: 'Daxil ol' }).click();
  await expect(page).not.toHaveURL(/login/);
}
