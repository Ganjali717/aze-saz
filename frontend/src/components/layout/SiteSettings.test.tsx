import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../test/mockApi';
import { renderWithApp } from '../../test/render';
import { ContactForm } from '../../features/forms/ContactForm';
import { Layout } from './Layout';

const site = (over: Record<string, unknown>) => ({
  contacts: { email: null, phone: null, address: null },
  socials: [],
  banner: null,
  maintenance: { on: false, message: null },
  extra: {},
  ...over,
});

const app = (
  <Routes>
    <Route element={<Layout />}>
      <Route path="/" element={<p>Ana səhifə məzmunu</p>} />
      <Route path="/cms" element={<p>CMS məzmunu</p>} />
    </Route>
  </Routes>
);

describe('site settings on the public site', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the active banner with its link', async () => {
    mockApi({ '/site': site({ banner: { active: true, text: 'Yeni səsyazmalar', link: '/media', level: 'info', until: null } }) });
    renderWithApp(app, { route: '/' });
    const region = await screen.findByRole('region', { name: 'Elan' });
    expect(region.textContent).toContain('Yeni səsyazmalar');
    expect(screen.getByRole('link', { name: 'Ətraflı →' }).getAttribute('href')).toBe('/media');
  });

  it('closes public pages in maintenance mode but not the CMS', async () => {
    mockApi({ '/site': site({ maintenance: { on: true, message: 'Saat 18:00-a qədər' } }) });
    renderWithApp(app, { route: '/' });
    expect(await screen.findByRole('heading', { name: 'Texniki işlər' })).toBeTruthy();
    expect(screen.getByText('Saat 18:00-a qədər')).toBeTruthy();
    expect(screen.queryByText('Ana səhifə məzmunu')).toBeNull();
  });

  it('keeps the CMS open in maintenance mode', async () => {
    mockApi({ '/site': site({ maintenance: { on: true, message: null } }) });
    renderWithApp(app, { route: '/cms' });
    expect(await screen.findByText('CMS məzmunu')).toBeTruthy();
  });

  it('fills «Kontaktlar» from the settings', async () => {
    mockApi({
      '/site': site({
        contacts: { email: 'info@goycheashig.az', phone: '+994 12 000 00 00', address: null },
        socials: [{ network: 'youtube', url: 'https://youtube.com/@goyce' }],
      }),
    });
    renderWithApp(<ContactForm />, { route: '/haqqinda/elaqe' });
    expect((await screen.findByRole('link', { name: 'info@goycheashig.az' })).getAttribute('href')).toBe('mailto:info@goycheashig.az');
    expect(screen.getByRole('link', { name: '+994 12 000 00 00' }).getAttribute('href')).toBe('tel:+994120000000');
    expect(screen.getByText('Əlavə olunacaq')).toBeTruthy(); // address not set
    expect(screen.getByRole('link', { name: 'youtube.com/@goyce' })).toBeTruthy();
  });
});
