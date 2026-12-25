import { expect, test } from '@playwright/test';
import { stub } from './cmsStub';

// QA #231: what Word puts on the clipboard, into the real editor.
test('a list and a table of Word stay a list and separate cells', async ({ page }) => {
  await stub(page);
  await page.goto('/cms/material/news/news-numune');
  const text = page.locator('.cms-rich-text').first();
  await text.click();
  await page.keyboard.press('ControlOrMeta+a');
  await text.evaluate((el) => {
    const li = (s: string) => `<p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>·<span>&nbsp;&nbsp;</span></span><![endif]>${s}</p>`;
    const data = new DataTransfer();
    data.setData('text/html', `<html><body>${li('Saz')}${li('Söz')}<table><tr><td><p>hüceyrə 1</p></td><td><p>hüceyrə 2</p></td></tr></table></body></html>`);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(text.locator('ul > li')).toHaveText(['Saz', 'Söz']);
  await expect(text).toContainText('hüceyrə 1 | hüceyrə 2');
  await expect(text).not.toContainText('·');
});

// QA #241.
test('a page without a text says so and writes no error', async ({ page }) => {
  const bad: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
  await page.route('**/api/v1/pages/*', (r) => r.fulfill({ status: 204 }));
  for (const path of ['/haqqinda/missiya', '/goyce/muhit', '/goyce']) {
    await page.goto(path);
    await expect(page.locator('.text-page').first()).toContainText('mənbələr əsasında hazırlanacaq');
  }
  expect(bad).toEqual([]);
});
