import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

// Shared by the CMS tests: rows as GET /cms/items answers them.
export const session = { user: { id: 'u1', email: 'redaktor@example.az', role: 'super_admin', csrfToken: 'x' } };
export const editors = {
  editors: [
    { id: 'u2', email: 'nigar.m@example.az', role: 'content_editor' },
    { id: 'u3', email: 'ramil.h@example.az', role: 'science_editor' },
    { id: 'u1', email: 'redaktor@example.az', role: 'super_admin' },
  ],
  tags: ['bahar', 'yoxla'],
};
export const dashboard = {
  dashboard: { workflow: {}, byKind: {}, newInbox: 0, trash: 0, redirects: 0, recentAudit: [] },
  sitemap: { urls: 0, builtAt: '2026-12-22T08:00:00Z' },
};

export const row = (kind: string, id: string, title: string, more: Record<string, unknown> = {}) => ({
  kind, id, slug: id, title, workflow: 'draft', sourceStatus: 'checking', rights: 'open', isSample: false,
  updatedAt: '2026-12-20T10:00:00Z', assignee: null, tags: [], filled: 50, missingRequired: ['sources'], missingRecommended: [], detail: {}, ...more,
});

export async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
}

export async function shot(page: Page, name: string) {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` });
}
