import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

// «İxrac» on the real server: the file has the rows of the page, in its order.
const take = async (page: Page, format: string, only = false) => {
  await page.getByRole('button', { name: /İxrac/ }).click();
  const scope = page.getByRole('menuitemradio', { name: only ? /^Yalnız seçilənlər/ : /^Bütün siyahı/ });
  if (await scope.count()) await scope.click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: format, exact: true }).click()]);
  await expect(page.getByRole('status').filter({ hasText: `Hazırdır: ${file.suggestedFilename()}` })).toBeVisible();
  return { name: file.suggestedFilename(), data: readFileSync(await file.path()) };
};
const names = (csv: Buffer) => csv.toString('utf8').replace('\ufeff', '').trim().split('\r\n').slice(1).map((l) => (l.startsWith('"') ? l.slice(1, l.indexOf('",')) : l.slice(0, l.indexOf(','))).replace(/ \(nümunə\)$/, ''));

test('the file of a filtered list has its rows, or the chosen ones', async ({ page }) => {
  test.skip(process.env.E2E_RUN !== 'numune', 'the database has no materials yet');
  test.setTimeout(90_000); // the sign-in may wait for a new code
  await signIn(page, 'demo-admin@goyce.local');
  await page.goto('/cms/material?kind=ashiq&sort=title&size=100');
  const rows = page.locator('.cms-list tbody tr td:nth-child(2) > a');
  await expect(rows.first()).toBeVisible();
  await expect(page.locator('.cms-list')).toHaveAttribute('aria-busy', 'false');
  const shown = (await rows.allInnerTexts()).map((x) => x.trim());
  expect(shown.length).toBeGreaterThan(3);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Baku' }).format(new Date());

  const csv = await take(page, 'CSV');
  expect(csv.name).toBe(`goyce-materiallar-${today}.csv`);
  expect(names(csv.data)).toEqual(shown);
  const excel = await take(page, 'Excel (.xlsx)');
  expect([excel.name, excel.data.subarray(0, 2).toString()]).toEqual([`goyce-materiallar-${today}.xlsx`, 'PK']);
  const pdf = await take(page, 'PDF');
  expect([pdf.name, pdf.data.subarray(0, 5).toString()]).toEqual([`goyce-materiallar-${today}.pdf`, '%PDF-']);

  await page.locator('.cms-list tbody input[type=checkbox]').nth(1).check();
  await page.locator('.cms-list tbody input[type=checkbox]').nth(2).check();
  expect(names((await take(page, 'CSV', true)).data)).toEqual(shown.slice(1, 3));
  expect(names((await take(page, 'CSV')).data)).toEqual(shown);

  // Each file is in the journal.
  await page.goto('/cms/audit');
  await expect(page.locator('.cms-journal').getByText('Siyahı ixrac olundu').first()).toBeVisible();
});
