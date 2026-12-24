// «Ustad — şəyird zənciri» on the home page and the page of the whole tree
// (EM 24.12): choosing somebody shows their kin and what each link rests on.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const shots = process.env.SHOTS_DIR ?? 'test-results';
const source = { title: 'Nümunə mənbə', citation: 'Bakı, 1999, s. 12', url: null };

// The links of the samples; the first one has a source.
const open = async (page: Page, width: number, path: string) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route('**/api/v1/lineage', async (route) => {
    const data = (await (await route.fetch()).json()) as { edges: { from: string; to: string }[] };
    await route.fulfill({ json: { ...data, edges: data.edges.map((e, i) => (i === 0 ? { ...e, status: 'confirmed', source } : { ...e, status: 'checking', source: null })) } });
  });
  await page.goto(path);
};
// The header and the bar of the phone stay where the screen is, not in a picture of a part.
const bare = (page: Page) => page.addStyleTag({ content: 'header.site-header, .tabbar, body > div > header { display: none !important; }' });
const axe = async (page: Page, of: string) => {
  const { violations } = await new AxeBuilder({ page }).include(of).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).join()}`)).toEqual([]);
};

test('the chain of the home page 1440: choose, look, the source, the keyboard', async ({ page }) => {
  await open(page, 1440, '/');
  const part = page.getByRole('region', { name: 'Söz ustaddan şəyirdə belə keçib' });
  await part.scrollIntoViewIfNeeded();
  const tree = part.getByRole('tree');
  const one = tree.getByRole('treeitem', { name: /Nümunə aşıq 1\b/ });
  const two = tree.getByRole('treeitem', { name: /Nümunə aşıq 2\b/ });
  await expect(one).toHaveAttribute('aria-level', '1');
  await expect(two).toHaveAttribute('aria-level', '2');

  await two.click();
  await expect(two).toHaveAttribute('aria-selected', 'true');
  await expect(one).toHaveClass(/kin/);
  await expect(tree.getByRole('treeitem', { name: /Nümunə aşıq 3\b/ })).toHaveClass(/dim/);
  const card = part.getByRole('region', { name: 'Nümunə aşıq 2' });
  await expect(card.getByRole('heading', { name: 'Ustadı' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Nümunə aşıq 1' })).toBeVisible();
  await expect(card.getByText('Nümunə mənbə')).toBeHidden();
  await card.getByLabel('Mənbə: Nümunə aşıq 1').click();
  await expect(card.getByText('Bakı, 1999, s. 12')).toBeVisible();
  await card.getByLabel('Mənbə: Nümunə aşıq 4').click();
  await expect(card.getByText('Bu əlaqənin mənbəyi hələ göstərilməyib.').first()).toBeVisible();
  await expect(part.locator('.line-field path.open').first()).toBeAttached(); // dashed
  await expect(part.locator('.line-field path:not(.open)')).toHaveCount(1);
  await expect(part.getByText('mənbə yoxlanılır').first()).toBeVisible();

  await two.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(one).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(one).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(tree.getByRole('treeitem', { name: /Nümunə aşıq 3\b/ })).toBeFocused();

  await page.mouse.move(0, 0);
  await bare(page);
  await part.screenshot({ path: `${shots}/s18-silsile-1440.png` });
  await axe(page, 'section:has(.line)');
  await part.getByRole('link', { name: /Bütün şəcərəni aç/ }).click();
  await expect(page).toHaveURL(/ustad-sagird/);
});

test('the chain of the home page 390: steps, the card under the name', async ({ page }) => {
  await open(page, 390, '/');
  const part = page.getByRole('region', { name: 'Söz ustaddan şəyirdə belə keçib' });
  const two = part.getByRole('button', { name: /Nümunə aşıq 2\b/ });
  await two.scrollIntoViewIfNeeded();
  await two.click();
  await expect(two).toHaveAttribute('aria-expanded', 'true');
  await part.getByLabel('Mənbə: Nümunə aşıq 1').click();
  await expect(part.getByText('Bakı, 1999, s. 12')).toBeVisible();
  for (const b of await part.locator('.line-node').all()) expect((await b.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await bare(page);
  await part.screenshot({ path: `${shots}/s18-silsile-390.png` });
  await axe(page, 'section:has(.line)');
});

for (const width of [1440, 390]) {
  test(`the whole tree ${String(width)}: search, size, drag`, async ({ page }) => {
    await open(page, width, '/ashiqlar/ustad-sagird');
    const search = page.getByLabel('Aşıq axtar');
    await search.fill('yoxdur belə');
    await expect(page.getByText('Bu adda aşıq şəcərədə yoxdur.')).toBeVisible();
    await search.fill('ASIQ 6'); // no ş, no ı: found all the same
    await page.getByRole('button', { name: 'Nümunə aşıq 6', exact: true }).click();
    const card = page.getByRole('region', { name: 'Nümunə aşıq 6' });
    await expect(card.getByRole('link', { name: 'Nümunə aşıq 3' })).toBeVisible();
    if (width === 1440) {
      const six = page.getByRole('treeitem', { name: /Nümunə aşıq 6\b/ });
      await expect(six).toBeFocused();
      const before = (await six.boundingBox())?.width ?? 0;
      await page.getByRole('button', { name: 'Yaxınlaşdır' }).click();
      await expect.poll(async () => (await six.boundingBox())?.width ?? 0).toBeGreaterThan(before * 1.2);
      const pan = page.getByRole('region', { name: /^Şəcərə xəritəsi/ });
      await pan.evaluate((e) => { e.scrollTo(0, 0); e.scrollIntoView({ block: 'center', behavior: 'instant' }); });
      const box = await pan.boundingBox();
      if (!box) throw new Error('no field');
      await page.mouse.move(box.x + 500, box.y + box.height - 40);
      await page.mouse.down();
      await page.mouse.move(box.x + 300, box.y + box.height - 40, { steps: 5 });
      await page.mouse.up();
      expect(await pan.evaluate((e) => e.scrollLeft)).toBeGreaterThan(100);
      await expect(six).toHaveAttribute('aria-selected', 'true'); // a drag chooses nobody
      await page.getByRole('button', { name: '100%' }).click();
    }
    await page.waitForTimeout(500);
    await bare(page);
    await page.screenshot({ path: `${shots}/s18-secere-${String(width)}.png`, fullPage: true });
    await axe(page, 'main');
  });
}
