import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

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

const DAY = 86_400_000;
export const boardCard = (kind: string, id: string, title: string, more: Record<string, unknown> = {}) => ({
  ...row(kind, id, title), stageAt: new Date(Date.now() - DAY / 2).toISOString(), comments: 0, late: false, next: ['in_edit', 'archived'], ...more,
});
/** GET /cms/board, as in mockup V2Lovhe. */
export const board = () => ({
  columns: [
    { workflow: 'draft', total: 1163, items: [boardCard('poem', 'numune-seir', 'Nümunə şeir…', { assignee: editors.editors[2] }), boardCard('media', 'numune-video', 'Nümunə ifaçı — «Nümunə hava»', { detail: { youtube: true }, missingRequired: ['rights'] })] },
    { workflow: 'in_edit', total: 1, items: [boardCard('ashiq', 'numune-asiq', 'Aşıq Nümunə', { workflow: 'in_edit', filled: 70, comments: 2, assignee: editors.editors[0], next: ['draft', 'in_review', 'archived'] })] },
    { workflow: 'in_review', total: 2, items: [boardCard('hava', 'numune-hava', 'Nümunə hava', { workflow: 'in_review', late: true, stageAt: new Date(Date.now() - 4 * DAY - 1000).toISOString(), assignee: editors.editors[1], next: ['draft', 'approved', 'archived'] }), boardCard('ashiq', 'numune-asiq-2', 'Aşıq Nümunə 2', { workflow: 'in_review', missingRequired: [], filled: 90, next: ['draft', 'approved', 'archived'] })] },
    { workflow: 'approved', total: 1, items: [boardCard('place', 'numune-kend', 'Nümunə kənd', { workflow: 'approved', missingRequired: [], filled: 100, next: ['draft', 'published', 'archived'] })] },
  ],
  publishedWeek: 6,
  online: [{ id: 'u2', email: 'nigar.m@example.az' }, { id: 'u3', email: 'ramil.h@example.az' }],
});

export async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
}

export async function shot(page: Page, name: string, part?: Locator) {
  if (process.env.SHOTS_DIR) await (part ?? page).screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` });
}
