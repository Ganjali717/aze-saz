import { fireEvent, screen } from '@testing-library/react';
import { useRoutes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/routes';
import { az } from '../../i18n/az';
import { mockApi } from '../../test/mockApi';
import { renderWithApp } from '../../test/render';
import type { Role } from './api';
import { greeting, initials, today, when } from './hello';
import { flat, navFor } from './sections';

function App() {
  return useRoutes(routes);
}

const session = { user: { id: 'u1', email: 'admin@test.az', role: 'super_admin', csrfToken: 'x' } };
const dashboard = {
  dashboard: { workflow: { draft: 3, published: 7 }, byKind: { ashiq: { draft: 3, published: 7 } }, newInbox: 2, trash: 0, redirects: 1, recentAudit: [] },
};

describe('CMS shell', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders only the CMS frame on /cms/*: no public header, topbar, mega menu or footer', async () => {
    mockApi({ '/cms/session': session, '/cms/dashboard': dashboard, '/site': { maintenance: { on: false }, extra: {} } });
    const { container } = renderWithApp(<App />, { route: '/cms/panel' });
    expect(await screen.findByRole('heading', { level: 1, name: /xeyir$/ })).toBeTruthy();
    expect(container.querySelector('.topbar, .site-header, .mega, footer, .footer')).toBeNull();
    expect(screen.getByRole('link', { name: 'Redaksiya' }).getAttribute('href')).toBe('/cms/panel');
    const toSite = screen.getByRole('link', { name: /Sayta keç/, hidden: true });
    expect(toSite.getAttribute('target')).toBe('_blank');
    expect(toSite.getAttribute('rel')).toContain('noopener');
    // Counters lead to the filtered list; zero is a muted dash.
    expect((await screen.findByRole('link', { name: '7' })).getAttribute('href')).toBe('/cms/material?kind=ashiq&workflow=published');
    expect(screen.getByRole('link', { name: /Qaralama/ }).getAttribute('href')).toBe('/cms/material?workflow=draft');
  });

  it('opens the CMS search with Ctrl+K and finds sections', async () => {
    mockApi({ '/cms/session': session, '/cms/dashboard': dashboard, '/cms/items': { items: [], nextCursor: null } });
    renderWithApp(<App />, { route: '/cms/panel' });
    await screen.findByRole('heading', { level: 1, name: /xeyir$/ });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const box = await screen.findByRole('combobox', { hidden: true }).catch(() => screen.getByPlaceholderText(az['cms.search.placeholder']));
    fireEvent.change(box, { target: { value: 'zibil' } });
    expect(screen.getByRole('option', { hidden: true, name: /Zibil qutusu/ })).toBeTruthy();
  });
});

describe('CMS navigation', () => {
  const ids = (role: Role) => flat(navFor(role)).map((x) => x.id);
  // The same rights as the server's matrix (backend internal/cms/roles.go).
  it('offers each role only the screens the server lets it open', () => {
    expect(ids('super_admin')).toEqual(['panel', 'material', 'zibil', 'media', 'menyu', 'futer', 'ust-zolaq', 'sehifeler', 'ana-sehife', 'tema', 'seo', 'moderasiya', 'istifadeci', 'tercume', 'ayarlar', 'audit']);
    expect(ids('science_editor')).toEqual(['panel', 'material', 'zibil', 'media', 'seo', 'moderasiya', 'tercume', 'ayarlar', 'audit']);
    expect(ids('content_editor')).toEqual(['panel', 'material', 'media', 'moderasiya', 'tercume']);
    expect(ids('media_archivist')).toEqual(['panel', 'material', 'media']);
    expect(navFor('science_editor').find((e) => e.icon === 'site')?.id).toBe('seo');
  });

  it('greets by the time of day and writes the date in Azerbaijani', () => {
    expect([4, 5, 11, 12, 17, 18].map(greeting)).toEqual(['cms.hello.evening', 'cms.hello.morning', 'cms.hello.morning', 'cms.hello.day', 'cms.hello.day', 'cms.hello.evening']);
    expect(today(new Date(2026, 11, 23))).toBe('Çərşənbə, 23 dekabr');
    expect(when(new Date(2026, 0, 5, 9, 7).toISOString())).toBe('05.01.2026, 09:07');
    expect([initials('ganjali.imanov@x.az'), initials('redaktor@x.az')]).toEqual(['GI', 'RE']);
  });
});

// EM: every CMS label in the az locale is Azerbaijani. Allowed: names of
// products and standards, and words Azerbaijani shares with English.
const ALLOWED = /^Media$|«kind»|\b(Media (fayl|arxiv|kitabxana)\p{L}*|SEO|CMS|CLI|JSON|HLS|MIME|PDF|URL|TOTP|2FA|Open Graph|Google Authenticator|Aegis|Audio|Video|Status|Id|sitemap\.xml|jpg|png|webp|GB|MB|api|user|create|email|role|slug)\b/gu;
const ENGLISH = /\b(the|and|of|with|image|images|media|file|files|draft|review|published|save|delete|edit|title|settings|search|upload|preview|version|trash|restore|redirect|login|password|admin|editor|kind|menu|footer|header|topbar|banner|link|page|home|cancel|close|open|yes|no|super|dashboard|item|items|new|back|user|users|type|workflow|sitemap)\b/i;

describe('CMS az locale', () => {
  const cmsKeys = Object.entries(az).filter(([k]) => k.startsWith('cms.'));

  it('has no English strings', () => {
    const bad = cmsKeys.filter(([, v]) => ENGLISH.test(v.replace(/\{\w+\}/g, '').replace(ALLOWED, ''))).map(([k, v]) => `${k}: ${v}`);
    expect(bad).toEqual([]);
  });

  it('labels every item field the API sends (backend domain JSON names)', () => {
    const fields =
      'abstract altNames ashiqIds audio author authors az bio birthYear body category chapters citation date deathYear definition description displayName durationSec en facts features field file files frets from genre genres glyph group havaId havaIds havaOfWeek height historicalName hls id images isDraft isEpic isOther isSample items key kind label lat lead letter level license licenseUrl licenses lists lon mapX mapY meta meter mime mode modernName name normalized note order origin original pageUrl parentId parts peaks period placeId poemForm portrait poster published recordedAt region rights role ru section slug source sourceId sourceStatus sourceUrl sources status steps strings subject taken term text title to topic tradition transcript transcription tuning type updatedAt url variants video width year image'.split(' ');
    expect(fields.filter((f) => !(`cms.f.${f}` in az))).toEqual([]);
  });
});
