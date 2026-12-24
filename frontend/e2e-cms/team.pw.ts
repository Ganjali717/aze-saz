import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signIn } from './signIn';

// The way of a new editor on the real server: the link, her own password and
// authenticator, the first sign-in, her profile, and the door closed again.
const code = (secret: string, step = 0) => {
  const bits = Array.from(secret).map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + step));
  const sum = createHmac('sha1', key).update(msg).digest();
  return String((sum.readUInt32BE((sum.readUInt8(19)) & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};

test('an editor is invited, joins, signs in, changes her profile, is shut out', async ({ browser }) => {
  test.setTimeout(90_000);
  const run = process.env.E2E_RUN ?? '';
  const email = `leyla-${run}@example.az`;
  const [password, second] = [`uzun-parol-${run}-1`, `uzun-parol-${run}-2`];
  const admin = await browser.newPage();
  await signIn(admin, 'demo-admin@goyce.local');
  await admin.goto('/cms/istifadeci');
  await admin.getByRole('button', { name: '+ Redaktor dəvət et' }).click();
  await admin.getByLabel('E-poçt').fill(email);
  await admin.getByLabel('Ad', { exact: true }).fill('Leyla Quliyeva');
  await admin.getByRole('button', { name: 'Dəvət keçidi yarat' }).click();
  const url = await admin.getByLabel('Keçid', { exact: true }).inputValue();

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(url);
  await page.getByText('Skan alınmır?').click();
  const secret = (await page.locator('.cms-join-qr code').innerText()).replace(/\s/g, '');
  const enter = async (c: string) => { await page.getByLabel('Rəqəm 1').click(); await page.keyboard.type(c); };
  await page.getByLabel(/^Parol/).fill(password);
  await enter('000000');
  await page.getByRole('button', { name: 'Hesabı yarat' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await enter(code(secret, -1));
  await page.getByRole('button', { name: 'Hesabı yarat' }).click();
  await expect(page.getByRole('heading', { name: 'Hesabınız hazırdır' })).toBeVisible();
  expect(page.url()).not.toContain('#');
  // The link is used up.
  const other = await context.newPage();
  await other.goto(url);
  await expect(other.getByRole('heading', { name: 'Keçid işləmir' })).toBeVisible();
  await other.close();

  await page.getByRole('link', { name: 'Daxil ol' }).click();
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(password);
  await page.getByRole('button', { name: 'Davam et' }).click();
  await expect(page.getByLabel('Rəqəm 1')).toBeFocused();
  await page.keyboard.type(code(secret));
  await page.getByRole('button', { name: 'Daxil ol' }).click();
  await expect(page).not.toHaveURL(/login/);

  await page.goto('/cms/profil');
  await expect(page.getByLabel('Ad', { exact: true })).toHaveValue('Leyla Quliyeva');
  await expect(page.getByText('bu cihaz')).toBeVisible();
  await page.getByLabel('Ad', { exact: true }).fill(`Leyla Q-${run}`);
  await page.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(page.locator('.cms-avatar').last()).toHaveText('LQ');
  await page.locator('input[type=file]').setInputFiles({ name: 'men.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAAOklEQVR4Xu3QMQ0AMAzEwDSQMhd2AVYh4V98BCz5vDuV0InoMoxxNcbVGFdjXI1xNcbVGFdjXI2Jrf7G6wFeMIMnngAAAABJRU5ErkJggg==', 'base64') });
  await expect(page.locator('.cms-me-picture img')).toHaveJSProperty('naturalWidth', 256);
  await page.getByLabel('Köhnə parol').fill('yanlis-parol-123');
  await page.getByLabel(/^Yeni parol/).fill(second);
  await page.getByRole('button', { name: 'Parolu dəyiş' }).click();
  await expect(page.getByText('Köhnə parol düzgün deyil.')).toBeVisible();
  await page.getByLabel('Köhnə parol').fill(password);
  await page.getByRole('button', { name: 'Parolu dəyiş' }).click();
  await expect(page.getByText('Parol dəyişdi.')).toBeVisible();

  await admin.reload();
  await admin.getByRole('button', { name: `: Leyla Q-${run}` }).click();
  await admin.getByRole('menuitem', { name: 'Girişi bağla' }).click();
  await admin.getByRole('button', { name: 'Bəli' }).click();
  await expect(admin.getByRole('row', { name: new RegExp(`Leyla Q-${run}`) }).getByText('Bağlıdır')).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/login/);
  await context.close();
  await admin.close();
});
