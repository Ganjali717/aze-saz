import { fireEvent, screen } from '@testing-library/react';
import { useRoutes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/routes';
import { az } from '../../i18n/az';
import { mockApi } from '../../test/mockApi';
import { renderWithApp } from '../../test/render';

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
    expect(await screen.findByRole('heading', { level: 1, name: 'Panel' })).toBeTruthy();
    expect(container.querySelector('.topbar, .site-header, .mega, footer, .footer')).toBeNull();
    expect(screen.getByText('Redaksiya')).toBeTruthy();
    const toSite = screen.getByRole('link', { name: /Sayta keç/ });
    expect(toSite.getAttribute('target')).toBe('_blank');
    expect(toSite.getAttribute('rel')).toContain('noopener');
    // Counters lead to the filtered list; zero is a muted dash.
    expect((await screen.findByRole('link', { name: '7' })).getAttribute('href')).toBe('/cms/material?kind=ashiq&workflow=published');
    expect(screen.getByRole('link', { name: /Qaralama/ }).getAttribute('href')).toBe('/cms/material?workflow=draft');
  });

  it('opens the CMS search with Ctrl+K and finds sections', async () => {
    mockApi({ '/cms/session': session, '/cms/dashboard': dashboard, '/cms/items': { items: [], nextCursor: null } });
    renderWithApp(<App />, { route: '/cms/panel' });
    await screen.findByRole('heading', { level: 1, name: 'Panel' });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const box = await screen.findByRole('combobox', { hidden: true }).catch(() => screen.getByPlaceholderText(az['cms.search.placeholder']));
    fireEvent.change(box, { target: { value: 'zibil' } });
    expect(screen.getByRole('option', { hidden: true, name: /Zibil qutusu/ })).toBeTruthy();
  });
});

// EM: every CMS label in the az locale is Azerbaijani. Allowed: names of
// products and standards, and words Azerbaijani shares with English.
const ALLOWED = /\b(Media (fayl|arxiv)\p{L}*|SEO|CMS|CLI|JSON|HLS|MIME|PDF|URL|TOTP|2FA|Open Graph|Google Authenticator|Aegis|Audio|Video|Status|Id|sitemap\.xml|jpg|png|webp|GB|MB|api|user|create|email|role|slug)\b/gu;
const ENGLISH = /\b(the|and|of|with|image|images|media|file|files|draft|review|published|save|delete|edit|title|settings|search|upload|preview|version|trash|restore|redirect|login|password|admin|editor|kind|menu|footer|header|topbar|banner|link|page|home|cancel|close|open|yes|no|super|dashboard|item|items|new|back|user|users|type|workflow|sitemap)\b/i;

describe('CMS az locale', () => {
  const cmsKeys = Object.entries(az).filter(([k]) => k.startsWith('cms.'));

  it('has no English strings', () => {
    const bad = cmsKeys.filter(([, v]) => ENGLISH.test(v.replace(ALLOWED, ''))).map(([k, v]) => `${k}: ${v}`);
    expect(bad).toEqual([]);
  });

  it('labels every item field the API sends (backend domain JSON names)', () => {
    const fields =
      'abstract altNames ashiqIds audio author authors az bio birthYear body category chapters citation date deathYear definition description displayName durationSec en facts features field file files frets from genre genres glyph group havaId havaIds havaOfWeek height historicalName hls id images isDraft isEpic isOther isSample items key kind label lat lead letter level license licenseUrl licenses lists lon mapX mapY meta meter mime mode modernName name normalized note order origin original pageUrl parentId parts peaks period placeId poemForm portrait poster published recordedAt region rights role ru section slug source sourceId sourceStatus sourceUrl sources status steps strings subject taken term text title to topic tradition transcript transcription tuning type updatedAt url variants video width year image'.split(' ');
    expect(fields.filter((f) => !(`cms.f.${f}` in az))).toEqual([]);
  });
});
