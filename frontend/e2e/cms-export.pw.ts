import { expect, test } from '@playwright/test';
import { axe, shot } from './cmsRows';
import { stub } from './cmsStub';

// «İxrac» on every list: what is asked of the server, and what is said when it
// refuses. The files themselves: backend/internal/export, e2e-cms/export.pw.ts.
const pages: [path: string, list: string, filter: Record<string, string>][] = [
  ['/cms/material?kind=ashiq&workflow=draft&sort=title&page=1&size=50', 'material', { kind: 'ashiq', workflow: 'draft', sort: 'title' }],
  ['/cms/zibil', 'zibil', {}],
  ['/cms/media?kind=image&q=saz', 'media', { kind: 'image', q: 'saz' }],
  ['/cms/moderasiya?status=yeni', 'muraciet', { status: 'yeni' }],
  ['/cms/istifadeci', 'komanda', {}],
  ['/cms/tercume?state=ready', 'tercume', { state: 'ready' }],
  ['/cms/seo', 'yonlendirme', {}],
  ['/cms/audit?group=text', 'audit', { group: 'text' }],
];

for (const [path, list, filter] of pages) {
  test(`export of ${list}`, async ({ page }) => {
    await stub(page);
    const asked: { list: string; format: string; filter: string; only?: string[] }[] = [];
    await page.route('**/api/v1/cms/exports', async (r) => {
      asked.push(r.request().postDataJSON() as (typeof asked)[number]);
      await new Promise((ok) => { setTimeout(ok, 300); });
      await r.fulfill({ status: 200, contentType: 'text/csv', headers: { 'Content-Disposition': `attachment; filename=goyce-${list}-2026-12-24.csv` }, body: '\ufeffAd\r\n' });
    });
    await page.goto(path);
    const button = page.getByRole('button', { name: /İxrac/ });
    await button.click();
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    expect((await page.getByRole('menuitem').allInnerTexts()).slice(0, 4)).toEqual(['CSV', 'CSV (;) — Excel üçün', 'Excel (.xlsx)', 'PDF']);
    const got = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'CSV', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Hazırlanır…' })).toBeDisabled();
    expect((await got).suggestedFilename()).toBe(`goyce-${list}-2026-12-24.csv`);
    await expect(page.getByText(`Hazırdır: goyce-${list}-2026-12-24.csv`)).toBeVisible();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ list, format: 'csv' });
    expect(asked.map((x) => x.only)).toEqual([undefined]);
    const query = Object.fromEntries([...new URLSearchParams(asked.map((x) => x.filter)[0])].filter(([, v]) => v));
    expect(query).toEqual(filter);
  });
}

for (const width of [1440, 390]) {
  test(`only the chosen rows, and a refusal ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await stub(page);
    const only: (string[] | undefined)[] = [];
    await page.route('**/api/v1/cms/exports', async (r) => {
      only.push((r.request().postDataJSON() as { only?: string[] }).only);
      await r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":{"code":"rate_limited","message":"x"}}' });
    });
    await page.goto('/cms/material');
    await page.getByRole('checkbox', { name: /Nümunə 1/ }).check();
    await page.getByRole('checkbox', { name: /Nümunə 3/ }).check();
    await page.getByRole('button', { name: /İxrac/ }).click();
    await expect(page.getByRole('menuitemradio', { name: 'Yalnız seçilənlər (2)' })).toHaveAttribute('aria-checked', 'true');
    await axe(page);
    await shot(page, `c12-ixrac-${String(width)}`);
    await page.getByRole('menuitem', { name: 'PDF' }).click();
    await expect(page.getByText('Çox tez-tez ixrac edirsiniz')).toBeVisible();
    await page.getByRole('button', { name: /İxrac/ }).click();
    await page.getByRole('menuitemradio', { name: 'Bütün siyahı (4)' }).click();
    await page.getByRole('menuitem', { name: 'PDF' }).click();
    await expect.poll(() => only).toEqual([['hava/numune-1', 'hava/numune-3'], undefined]);
  });
}
