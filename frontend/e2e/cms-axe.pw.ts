import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Audit: axe (WCAG 2.x A/AA) on every CMS section behind the login, at 320,
// 375 and 1440, and no horizontal overflow. The CMS API is stubbed: the e2e server has no database.
const session = { user: { id: 'u1', email: 'redaktor@example.az', role: 'super_admin', csrfToken: 'x' } };
const item = (i: number) => ({
  kind: i % 2 ? 'hava' : 'ashiq', id: `numune-${String(i)}`, slug: `numune-${String(i)}`, title: `Nümunə ${String(i)}`,
  workflow: ['draft', 'in_review', 'published'][i % 3], sourceStatus: 'checking', rights: 'open', isSample: true, updatedAt: '2026-12-21T10:00:00Z',
  assignee: null, tags: [], filled: 50, missingRequired: [], missingRecommended: [], detail: {},
});
const at = '2026-12-22T08:10:00Z';
const answers: Record<string, unknown> = {
  session,
  dashboard: { dashboard: { workflow: { draft: 3, published: 7 }, byKind: { ashiq: { draft: 3, published: 7 } }, newInbox: 1, trash: 1, redirects: 1, recentAudit: [{ id: 1, at, actor: 'redaktor@example.az', action: 'login' }] }, sitemap: { urls: 10, builtAt: at } },
  items: { items: [1, 2, 3, 4].map(item), nextCursor: null, counts: { ashiq: 2, hava: 2 } },
  editors: { editors: [], tags: [] },
  users: { items: [{ id: 'u1', email: 'redaktor@example.az', role: 'super_admin', active: true, createdAt: at }, { id: 'u2', email: 'demo-content@goyce.local', role: 'content_editor', active: true, createdAt: at, isDemo: true }] },
  audit: { items: [{ id: 1, at, actor: 'redaktor@example.az', action: 'workflow:published', entityKind: 'ashiq', entityId: 'numune-1' }], nextCursor: null },
  trash: { items: [{ kind: 'ashiq', id: 'ashiq-x', title: 'Aşıq x', actorEmail: 'redaktor@example.az', deletedAt: at }] },
  redirects: { items: [{ id: 1, from: '/kohne', to: '/yeni', note: null, createdAt: at }] },
  submissions: { items: [{ id: 's1', form: 'material', name: 'Nümunə', email: 'numune@example.az', subject: 'Mövzu', materialType: 'foto', message: 'Mətn', status: 'yeni', createdAt: at }] },
  'settings/site': { value: { contacts: { address: null, phone: null, email: null }, socials: [], banner: { on: false, text: null, link: null, level: 'info', until: null }, maintenance: { on: false, message: null } }, updatedAt: at, actorEmail: '', networks: ['youtube'] },
  'settings/menu': { value: { sections: [] }, updatedAt: at },
  'settings/footer': { value: { about: null, columns: [] }, updatedAt: at },
  'settings/topbar': { value: { links: [] }, updatedAt: at },
  featured: { ashiqIds: ['ashiq-1'], havaIds: [], havaOfWeek: null },
  sitemap: { urls: 10, builtAt: at },
};
async function stub(page: Page) {
  await page.route('**/api/v1/cms/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace(/^.*\/cms\//, '');
    const key = Object.keys(answers).find((k) => p === k || p.startsWith(`${k}/`) || p.startsWith(`${k}?`));
    await route.fulfill({ json: key ? answers[key] : {} });
  });
}
const sections = ['panel', 'material', 'moderasiya', 'media', 'istifadeci', 'audit', 'seo', 'menyu', 'zibil', 'ayarlar'];
for (const width of [320, 375, 1440]) {
  test.describe(`CMS axe ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const s of sections) {
      test(s, async ({ page }) => {
        await stub(page);
        await page.goto(`/cms/${s}`);
        await page.waitForLoadState('networkidle');
        await expect(page.locator('.cms-rail')).toBeVisible();
        await expect(page.locator('h1')).toHaveCount(1);
        // Nothing wider than the screen (tables scroll inside their region).
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
      });
    }
  });
}
