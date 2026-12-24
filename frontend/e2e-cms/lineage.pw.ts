import { expect, test } from '@playwright/test';
import { signIn } from './signIn';

// «Şəcərə» on the real server: a new link is a draft, after
// publishing a visitor sees it with its source; removed, it goes again.
test('a new link comes to the site with its source, and goes', async ({ page, browser }) => {
  test.skip(process.env.E2E_RUN !== 'numune', 'the database has no materials yet');
  test.setTimeout(120_000); // the sign-in may wait for a new code
  await signIn(page, 'demo-admin@goyce.local');
  await page.setViewportSize({ width: 1440, height: 900 });
  // What the site says of the ninth: their teachers in the card. A new
  // visitor each time: a browser keeps public answers for a minute.
  let visitor = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const teachers = async () => {
    await visitor.close();
    visitor = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await visitor.goto('/ashiqlar/ustad-sagird');
    await visitor.getByLabel('Aşıq axtar').fill('Nümunə aşıq 9');
    await visitor.getByRole('button', { name: 'Nümunə aşıq 9', exact: true }).click();
    const card = visitor.getByRole('region', { name: 'Nümunə aşıq 9', exact: true });
    await expect(card).toBeVisible();
    return { card, names: await card.getByRole('link', { name: /^Nümunə aşıq/ }).allInnerTexts() };
  };
  expect((await teachers()).names).not.toContain('Nümunə aşıq 1');

  await page.goto('/cms/secere');
  await page.getByRole('treeitem', { name: /Nümunə aşıq 1\b/ }).press('Enter');
  await page.getByRole('button', { name: 'Şəyird əlavə et' }).press('Enter');
  const form = page.getByRole('form', { name: 'Əlaqə əlavə et' });
  await form.getByRole('combobox', { name: 'Şəyird' }).fill('Nümunə aşıq 9');
  await form.locator('[role=listbox] [role=option]').filter({ hasText: /^Nümunə aşıq 9/ }).click();
  await form.getByRole('combobox', { name: 'Mənbə *' }).fill('Mənbə elmi');
  await form.locator('[role=listbox] [role=option]').filter({ hasText: 'Mənbə elmi redaksiya' }).click();
  await form.getByLabel('Səhifə').fill('s. 77');
  await form.getByRole('button', { name: 'Yadda saxla' }).press('Enter');
  await expect(page.getByText('Qaralama saxlanıldı')).toBeVisible();
  expect((await teachers()).names).not.toContain('Nümunə aşıq 1'); // a draft only

  const publish = async () => {
    await page.getByRole('button', { name: /^Dərc et/ }).click();
    await page.getByRole('button', { name: 'Bəli, dərc et' }).click();
    await expect(page.getByText('Şəcərə dərc olundu').last()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Dərc et/ })).toBeDisabled();
  };
  await publish();
  await expect(async () => { expect((await teachers()).names).toContain('Nümunə aşıq 1'); }).toPass({ timeout: 45_000 });
  const { card } = await teachers();
  await card.getByLabel('Mənbə: Nümunə aşıq 1').click();
  await expect(card.getByText(/^Mənbə elmi redaksiya.*s\. 77.*Təsdiqlənib$/)).toBeVisible();

  // The editor of the ashiq has the same link.
  await page.getByRole('treeitem', { name: /Nümunə aşıq 9\b/ }).press('Enter');
  await page.getByRole('link', { name: 'Aşığın materialını aç' }).click();
  await expect(page.getByRole('group', { name: 'Ustadı' }).getByRole('link', { name: /Nümunə aşıq 1\b/ })).toBeVisible();

  await page.goto('/cms/secere');
  await page.getByRole('treeitem', { name: /Nümunə aşıq 9\b/ }).press('Enter');
  await page.getByRole('button', { name: /^Əlaqəni sil: Nümunə aşıq 1 / }).click();
  await expect(page.getByRole('region', { name: 'Nümunə aşıq 9' }).getByText('silinəcək')).toBeVisible();
  await publish();
  await expect(async () => { expect((await teachers()).names).not.toContain('Nümunə aşıq 1'); }).toPass({ timeout: 45_000 });
  await visitor.close();
});
