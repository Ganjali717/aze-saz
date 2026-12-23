import { execFileSync } from 'node:child_process';
import { expect, type Page } from '@playwright/test';

/** Signs in a demo user (api dev users). A TOTP code works once: one sign-in
 * per user within 30 seconds. */
export async function signIn(page: Page, email: string) {
  const out = execFileSync(process.env.E2E_API_BIN ?? 'api', ['dev', 'totp', '--email', email], { encoding: 'utf8' });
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
