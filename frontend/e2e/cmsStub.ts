import { type Page } from '@playwright/test';
import { board, session } from './cmsRows';

// Answers for every CMS screen: the e2e server has no database.
export const newsDoc = {
  kind: 'news', id: 'news-numune', workflow: 'draft', updatedAt: '2026-12-23T10:00:00Z', rev: 1, relations: [], nextStates: ['in_edit'],
  fields: { slug: 'numune', title: 'Nümunə xəbər', category: 'Tədbir', date: null, lead: 'Qısa mətn', body: 'Mətn' },
  editorial: { sourceStatus: 'checking', rights: 'open', editorNote: null, sourceIds: ['src-1'], isSample: true },
  readiness: { filled: 85, missingRequired: ['date'], missingRecommended: [] },
};

const item = (i: number) => ({
  kind: i % 2 ? 'hava' : 'ashiq', id: `numune-${String(i)}`, slug: `numune-${String(i)}`, title: `Nümunə ${String(i)}`,
  workflow: ['draft', 'in_review', 'published'][i % 3], sourceStatus: 'checking', rights: 'open', isSample: true, updatedAt: '2026-12-21T10:00:00Z',
  assignee: null, tags: [], filled: 50, missingRequired: [], missingRecommended: [], detail: {},
});
const at = '2026-12-22T08:10:00Z';
// The builder of the lineage: live links, a new one, a suggestion, a warning.
export function lineage() {
  const who = (n: number, period: string, birthYear: number | null, workflow = 'published') => ({ id: `ashiq-${String(n)}`, slug: `numune-asiq-${String(n)}`, displayName: `Nümunə aşıq ${String(n)}`, glyph: 'N', period, place: 'Kənd A', birthYear, deathYear: null, workflow });
  const link = (from: number, to: number, x: object = {}) => ({ id: `rel-${String(from)}-${String(to)}`, relationId: `rel-${String(from)}-${String(to)}`, state: 'live', type: 'teacher_of', from: `ashiq-${String(from)}`, to: `ashiq-${String(to)}`, sourceId: 'source-1', page: 's. 12', status: 'confirmed', note: null, years: null, snippet: '', actorEmail: '', ...x });
  return {
    ashiqs: [who(1, 'XIX əsr', 1801), who(2, 'XIX–XX əsr', 1840), who(3, 'XIX–XX əsr', 1795), who(4, 'XX əsr', null), who(5, 'XX əsr', null, 'draft'), who(6, 'XX əsr', null)],
    links: [link(1, 2), link(1, 3, { sourceId: null, page: null, status: 'checking' }), link(2, 4, { id: 'd1', relationId: '', state: 'new' })],
    suggestions: [link(2, 5, { id: 'd2', relationId: '', state: 'suggested', status: 'checking', snippet: 'Nümunə aşıq 2-nin şəyirdi olub.' })],
    pins: {}, pinsChanged: false,
    warnings: [{ kind: 'nosource', bad: false, ashiqs: ['ashiq-1', 'ashiq-3'], link: 'rel-1-3' }, { kind: 'older', bad: false, ashiqs: ['ashiq-1', 'ashiq-3'], link: 'rel-1-3' }, { kind: 'alone', bad: false, ashiqs: ['ashiq-5'] }, { kind: 'alone', bad: false, ashiqs: ['ashiq-6'] }],
    versions: [{ n: 2, links: 2, actorEmail: 'redaktor@example.az', at }, { n: 1, links: 1, actorEmail: 'ramil.h@example.az', at }],
    sources: { 'source-1': 'Nümunə kitab' }, hideUnproven: false,
  };
}
export const answers: Record<string, unknown> = {
  session,
  'items/news/news-numune': newsDoc,
  'items/news/news-numune/preview': { ...newsDoc.fields, ...newsDoc.editorial, id: 'news-numune', updatedAt: newsDoc.updatedAt, isDraft: true, prev: null, next: null, other: [] },
  'items/news/news-numune/team': {
    comments: [
      { id: 'c1', parentId: null, authorId: 'u2', authorEmail: 'ramil.h@example.az', field: 'body', quote: 'Mətn', body: '@redaktor mənbə hanı?', resolvedAt: null, createdAt: '2026-12-22T08:10:00Z' },
      { id: 'c2', parentId: 'c1', authorId: 'u1', authorEmail: 'redaktor@example.az', field: '', quote: '', body: 'Bu gün əlavə edirəm.', resolvedAt: null, createdAt: '2026-12-22T09:10:00Z' },
      { id: 'c3', parentId: null, authorId: 'u2', authorEmail: 'ramil.h@example.az', field: '', quote: '', body: 'Köhnə şərh', resolvedAt: '2026-12-22T10:10:00Z', createdAt: '2026-12-21T08:10:00Z' },
    ],
    here: ['ramil.h@example.az'],
    plan: null,
  },
  'items/hava/hava-1': {
    ...newsDoc, kind: 'hava', id: 'hava-1', fields: { slug: 'numune-hava', name: 'Nümunə hava', altNames: ['Başqa ad'], group: '', features: ['audio'], durationSec: null, mode: null, meter: null, origin: null, description: 'Təsvir', tuning: null, poemForm: null, region: 'Göyçə' },
    readiness: { filled: 50, missingRequired: ['sources'], missingRecommended: ['mode', 'meter'] },
    relations: [
      { id: 'r1', type: 'performed', from: { kind: 'ashiq', id: 'ashiq-1' }, to: { kind: 'hava', id: 'hava-1' }, sourceId: 'source-1', status: 'checking', note: null },
      { id: 'r2', type: 'performed', from: { kind: 'ashiq', id: 'ashiq-2' }, to: { kind: 'hava', id: 'hava-1' }, sourceId: null, status: 'checking', note: null },
      { id: 'r3', type: 'recording_of', from: { kind: 'media', id: 'media-1' }, to: { kind: 'hava', id: 'hava-1' }, sourceId: null, status: 'checking', note: null },
    ],
  },
  'items/poem/poem-1': {
    ...newsDoc, kind: 'poem', id: 'poem-1', fields: { slug: 'numune-seir', title: 'Nümunə şeir', genre: '', topic: null, isEpic: false, chapters: [], text: { original: 'Birinci misra\nİkinci misra', transcription: null, normalized: null, published: null, variants: [{ sourceId: 'source-1', text: 'Başqa misra' }] } },
    readiness: { filled: 60, missingRequired: ['ashiqId'], missingRecommended: [] },
  },
  translations: { items: [{ kind: 'news', id: 'news-numune', title: 'Nümunə xəbər', en: 'ready', ru: 'checking' }, { kind: 'poem', id: 'poem-1', title: 'Nümunə şeir', en: '', ru: '' }], total: 2, page: 1, pageSize: 50, counts: { total: 100, en: 62, ru: 41 } },
  'items/news/news-numune/translations': { fields: ['title', 'lead', 'body'], items: [{ lang: 'en', fields: { title: 'Sample news' }, rich: null, status: 'checking', stale: true, actorEmail: 'ramil.h@example.az', updatedAt: '2026-12-23T10:00:00Z' }] },
  titles: { items: [{ kind: 'hava', id: 'hava-1', title: 'Nümunə hava' }, { kind: 'ashiq', id: 'ashiq-1', title: 'Aşıq Nümunə' }, { kind: 'ashiq', id: 'ashiq-2', title: 'Aşıq İkinci' }, { kind: 'media', id: 'media-1', title: 'Nümunə yazı' }, { kind: 'source', id: 'source-1', title: 'Nümunə kitab' }, { kind: 'source', id: 'src-1', title: 'Nümunə mənbə' }] },
  library: {
    kinds: { image: 2, audio: 1, video: 2, document: 1 },
    folders: [{ id: 'f1', name: 'Tarixi fotolar', count: 1 }],
    items: [
      { id: 'media-1', title: 'elesger-portret.jpg', kind: 'image', durationSec: null, youtube: false, workflow: 'draft', rights: 'open', folderId: null, status: 'scanning' },
      { id: 'media-2', title: 'Nümunə video', kind: 'video', durationSec: null, youtube: true, workflow: 'published', rights: 'open', folderId: null, status: '' },
      { id: 'media-3', title: 'saz-sesi.ogg', kind: 'audio', durationSec: 134, youtube: false, workflow: 'published', rights: 'open', folderId: null, status: 'ready' },
      { id: 'media-4', title: 'ustad-dersi.mp4', kind: 'video', durationSec: null, youtube: false, workflow: 'draft', rights: 'open', folderId: null, status: 'processing' },
      { id: 'media-5', title: 'Zod aşırımı.jpg', kind: 'image', durationSec: null, youtube: false, workflow: 'published', rights: 'open', folderId: 'f1', status: 'ready' },
      { id: 'media-6', title: 'Kitab.pdf', kind: 'document', durationSec: null, youtube: false, workflow: 'draft', rights: 'open', folderId: null, status: 'failed', error: 'the uploaded file is gone' },
    ],
    total: 6,
    page: 1,
    pageSize: 50,
  },
  'media/media-1/usage': { items: [{ kind: 'news', id: 'news-numune', title: 'Nümunə xəbər', how: 'image' }, { kind: 'ashiq', id: 'ashiq-1', title: 'Aşıq Nümunə', how: 'relation' }] },
  'media/media-1/job': { job: { status: 'scanning', originalName: 'elesger-portret.jpg', updatedAt: at }, files: [] },
  uploads: { items: [] },
  mentions: { items: [{ id: 'c1', kind: 'news', itemId: 'news-numune', parentId: null, authorId: 'u2', authorEmail: 'ramil.h@example.az', field: '', quote: '', body: '@redaktor mənbə hanı?', resolvedAt: null, createdAt: '2026-12-22T08:10:00Z' }] },
  board: board(),
  dashboard: { dashboard: { workflow: { draft: 3, published: 7 }, byKind: { ashiq: { draft: 3, published: 7 } }, newInbox: 1, trash: 1, redirects: 1, recentAudit: [{ id: 1, at, actor: 'redaktor@example.az', action: 'login' }] }, sitemap: { urls: 10, builtAt: at } },
  items: { items: [1, 2, 3, 4].map(item), total: 4, page: 1, pageSize: 50, counts: { ashiq: 2, hava: 2 } },
  'items/media/media-1': { ...newsDoc, kind: 'media', id: 'media-1', fields: { title: 'Nümunə foto' } },
  'items/source/source-1': { ...newsDoc, kind: 'source', id: 'source-1', fields: { title: 'Nümunə kitab' } },
  editors: { editors: [{ id: 'u1', email: 'redaktor@example.az' }, { id: 'u2', email: 'ramil.h@example.az' }], tags: [] },
  users: { items: [{ id: 'u1', email: 'redaktor@example.az', role: 'super_admin', active: true, createdAt: at }, { id: 'u2', email: 'demo-content@goyce.local', role: 'content_editor', active: true, createdAt: at, isDemo: true }], total: 2, page: 1, pageSize: 50 },
  invites: { items: [{ id: 'i1', email: 'leyla.q@example.az', name: 'Leyla Q.', role: 'media_archivist', createdAt: at, expiresAt: '2099-01-01T00:00:00Z' }] },
  links: { url: 'https://goycheashig.az/cms/devet#nümunə-açar' },
  'link/open': { kind: 'invite', email: 'leyla.q@example.az', name: 'Leyla Q.', role: 'media_archivist', secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/goycheashig.az:leyla.q%40example.az?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=goycheashig.az' },
  me: { recoveryLeft: 8, name: 'Redaktor Elçin', email: 'redaktor@example.az', role: 'super_admin', avatar: false, sessions: [
    { id: 's1', agent: 'Chrome · Windows', createdAt: at, lastSeenAt: at, current: true }, { id: 's2', agent: 'Safari · iPhone', createdAt: at, lastSeenAt: at, current: false }] },
  'items/ashiq/ashiq-1/versions': { items: [{ n: 3, action: 'item_updated', actorEmail: '', savedAt: '2026-12-23T08:10:00Z' }, { n: 2, action: 'item_updated', actorEmail: '', savedAt: at }] },
  audit: { items: [{ id: 5, at, actor: 'ramil.h@example.az', action: 'item_updated', entityKind: 'ashiq', entityId: 'ashiq-1', diff: { bio: ['On beş yaşından şəyirdlik edib', 'On dörd yaşından şəyirdlik edib'] } }, { id: 4, at, actor: 'redaktor@example.az', action: 'item_autosaved', entityKind: 'ashiq', entityId: 'ashiq-2' }, { id: 3, at, actor: 'redaktor@example.az', action: 'item_autosaved', entityKind: 'ashiq', entityId: 'ashiq-2' }, { id: 2, at, actor: 'redaktor@example.az', action: 'login' }, { id: 1, at, actor: 'redaktor@example.az', action: 'workflow:published', entityKind: 'ashiq', entityId: 'numune-1' }], total: 5, page: 1, pageSize: 50 },
  trash: { items: [{ kind: 'ashiq', id: 'ashiq-x', title: 'Aşıq x', actorEmail: 'redaktor@example.az', deletedAt: new Date(Date.now() - 86_400_000).toISOString() }], total: 1, page: 1, pageSize: 50 },
  redirects: { items: [{ id: 1, from: '/ashiq/elesger-aliyev', to: '/ashiq/elesger', note: 'slug: elesger-aliyev → elesger', actorEmail: 'redaktor@example.az', createdAt: at }], total: 1, page: 1, pageSize: 50 },
  submissions: { items: [{ id: 's1', form: 'material', name: 'Nümunə', email: 'numune@example.az', subject: 'Mövzu', materialType: 'foto', message: 'Babamın arxivindən. Aşıq Alının ifası olduğu deyilir.', status: 'yeni', createdAt: at, files: [{ mediaId: 'media-3', name: 'ali-1960.mp3', kind: 'audio', status: 'ready', scan: 'clean' }, { mediaId: 'media-1', name: 'toy.jpg', kind: 'image', status: 'scanning', scan: '' }] }, { id: 's2', form: 'contact', name: 'Universitet', email: 'u@example.az', subject: 'Əməkdaşlıq təklifi', materialType: '', message: 'Salam', status: 'cavab', createdAt: at, files: [] }], total: 2, fresh: 1, page: 1, pageSize: 50 },
  'settings/site': { value: { lineage: { hideUnproven: false }, saz: { base: 57, tunings: [{ name: 'Ayaq', steps: [0, -5, -7], confirmed: false }, { name: 'Misri', steps: [0, -5, -12], confirmed: true }] }, general: { topline: null, slogan: null }, contacts: { address: null, phone: null, email: null }, socials: [], banner: { on: false, text: null, link: null, level: 'info', until: null }, maintenance: { on: false, message: null } }, updatedAt: at, actorEmail: '', networks: ['youtube'] },
  'site-theme': {
    colors: { paper: '#faf9f6', parch: '#f1eee8', parch2: '#e6e1d8', line: '#ddd8cd', ink: '#1b1916', ink2: '#3a352f', muted: '#5a544b', pom: '#8f2d2a', pom2: '#a9403a', gold: '#b88a3e', gold2: '#d9b36a', night: '#16211f', teal: '#24403b', teal2: '#2f5650', ok: '#3d6b4f', on: '#ffffff', card: '#ffffff', link: '#8f2d2a' },
    fonts: { cormorant: "'Cormorant Garamond', serif", inter: 'Inter, sans-serif', georgia: 'Georgia, serif', arial: 'Arial, sans-serif' },
    pairs: [{ text: 'ink', on: 'paper', min: 4.5 }, { text: 'link', on: 'paper', min: 4.5 }, { text: 'on', on: 'pom', min: 4.5 }, { text: 'on', on: 'night', min: 4.5 }],
  },
  site: { items: [
    { key: 'page:home', draft: null, live: null, rev: 3, published: null, hasDraft: true, actorEmail: 'redaktor@example.az', updatedAt: at },
    { key: 'page:s/fond', draft: null, live: null, rev: 2, published: 1, hasDraft: false, actorEmail: 'redaktor@example.az', updatedAt: at },
  ] },
  'site/page:s/fond': { doc: { key: 'page:s/fond', rev: 2, published: 2, hasDraft: true, actorEmail: 'redaktor@example.az', updatedAt: at,
    live: { title: { az: 'Fond haqqında' }, blocks: [{ id: 'a', type: 'hero', heading: { az: 'Fond haqqında' } }] },
    draft: { title: { az: 'Fond haqqında' }, blocks: [
      { id: 'a', type: 'hero', heading: { az: 'Sazın *yaddaşı*' }, text: { az: 'Göyçə aşıqlarının irsi.' }, buttons: [{ label: { az: 'Havalar' }, to: '/havalar' }] },
      { id: 'b', type: 'quote', text: { az: 'Söz sazla yaşayır' } }, { id: 'c', type: 'gallery' }, { id: 'd', type: 'banner', hidden: true, text: { az: 'Elan' } },
    ] } }, versions: [{ n: 2, note: '', actorEmail: 'redaktor@example.az', publishedAt: at }, { n: 1, note: '', actorEmail: 'ramil.h@example.az', publishedAt: at }] },
  lineage: lineage(),
  'ashiq-week': { weeks: [{ week: '2026-12-21', ashiqId: 'ashiq-1', pinned: false, name: 'Nümunə aşıq 1' }, { week: '2026-12-28', ashiqId: 'ashiq-2', pinned: true, name: 'Nümunə aşıq 2' }], ready: 2, waiting: 40, excluded: ['ashiq-3'] },
  featured: { ashiqIds: ['ashiq-1'], havaIds: ['hava-1'], havaOfWeek: null },
  sitemap: { urls: 1123, builtAt: at, auto: 214 },
};

export async function stub(page: Page) {
  await page.route('**/api/v1/cms/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace(/^.*\/cms\//, '');
    const kind = new URL(route.request().url()).searchParams.get('kind');
    if (p === 'items' && (kind === 'media' || kind === 'source')) {
      const title = kind === 'media' ? 'Nümunə foto' : 'Nümunə kitab';
      await route.fulfill({ json: { items: [{ ...item(2), kind, id: `${kind}-1`, title, workflow: 'published', detail: kind === 'media' ? { mediaKind: 'image' } : {} }], total: 1, page: 1, pageSize: 50 } });
      return;
    }
    const key = Object.keys(answers).find((k) => p === k) ?? Object.keys(answers).find((k) => p.startsWith(`${k}/`));
    if (p.startsWith('site/')) {
      const name = decodeURIComponent(p.slice(5));
      if (name.endsWith('/preview')) {
        const { value } = route.request().postDataJSON() as { value: { blocks: { hidden?: boolean }[] } };
        return route.fulfill({ json: { ...value, blocks: value.blocks.filter((b) => !b.hidden), data: {} } });
      }
      if (route.request().method() !== 'GET') return route.fulfill({ json: { rev: 9, version: 3 } });
      return route.fulfill({ json: answers[`site/${name}`] ?? { doc: { key: name, draft: null, live: null, rev: 0, published: null, hasDraft: false, actorEmail: '', updatedAt: at }, versions: [] } });
    }
    if (p.endsWith('/preview') && !(p in answers)) return route.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
    // Without this the prefix below answers with the list of materials, and the
    // editor breaks on a version that has no action.
    if (p.endsWith('/versions') && !(p in answers)) return route.fulfill({ json: { items: [] } });
    if (p.endsWith('/team') && !(p in answers)) return route.fulfill({ json: { comments: [], here: [], plan: null } });
    await route.fulfill({ json: key ? answers[key] : {} });
  });
}
export const sections = ['panel', 'material', 'secere', 'moderasiya', 'media', 'istifadeci', 'profil', 'audit', 'seo', 'menyu', 'futer', 'ust-zolaq', 'sehifeler', 'ana-sehife', 'tema', 'sehifeler/s/fond', 'zibil', 'ayarlar', 'tercume'];
