import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { brand } from '../../config/brand';
import { features } from '../../config/features';
import { mockApi } from '../../test/mockApi';
import { renderWithApp } from '../../test/render';
import { Footer } from './Footer';
import { Header } from './Header';
import { Topbar } from './Topbar';

describe('Topbar', () => {
  it('is there only with links of the editors', async () => {
    mockApi({});
    const { unmount } = renderWithApp(<Topbar />);
    expect(document.querySelector('.topbar')).toBeNull();
    unmount();
    mockApi({ '/site': { maintenance: { on: false }, extra: { topbar: { links: [{ label: { az: 'Festival' }, to: '/xeberler' }] } } } });
    renderWithApp(<Topbar />);
    expect((await screen.findByRole('link', { name: 'Festival' })).getAttribute('href')).toBe('/xeberler');
    expect(screen.getByText(brand.fullName)).toBeTruthy();
  });
});

describe('Header', () => {
  it('is one row: brand, navigation, search, vision mode, language', () => {
    renderWithApp(<Header />);
    expect(screen.getByRole('button', { name: 'Görmə rejimi: kontrast, rəng, şrift' }).getAttribute('aria-expanded')).toBe('false');
    // Without recordings there is no radio.
    expect(screen.queryByRole('button', { name: 'Göyçə radiosu' })).toBeNull();
    const langs = screen.getByRole('group', { name: 'Dil seçimi' });
    expect(within(langs).getAllByRole('button').map((b) => b.textContent)).toEqual(features.languages.map((l) => l.toUpperCase()));
    expect(screen.getByRole('button', { name: 'Axtarış (Ctrl+K)' }).getAttribute('title')).toBe('Axtarış (Ctrl+K)');
    // No permanent search box in the header: the overlay is the search.
    expect(screen.queryByRole('searchbox')).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Əsas menyu' });
    expect(within(nav).getAllByRole('link').filter((a) => a.closest('.nav-item') && !a.closest('.mega')).map((a) => a.textContent)).toEqual(['Aşıqlar', 'Havalar', 'Şeirlər', 'Elmi irs', 'Arxiv', 'Göyçə', 'Tədris', 'Xəbərlər']);
  });

  it.each([
    ['the search button', async (u: ReturnType<typeof userEvent.setup>) => { await u.click(screen.getByRole('button', { name: 'Axtarış (Ctrl+K)' })); }],
    ['Ctrl+K', async (u: ReturnType<typeof userEvent.setup>) => { await u.keyboard('{Control>}k{/Control}'); }],
    ['«/»', async (u: ReturnType<typeof userEvent.setup>) => { await u.keyboard('/'); }],
  ])('opens the search overlay with %s, closes it with Escape and returns focus', async (_, open) => {
    renderWithApp(<Header />);
    const user = userEvent.setup();
    await open(user);
    const dialog = screen.getByRole('dialog', { name: 'Axtarış' });
    const input = within(dialog).getByRole('searchbox', { name: 'Axtarış' });
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('placeholder')).toBe('Aşıq, hava, şeir, kitab, media, kənd...');
    expect(within(dialog).getByRole('button', { name: 'Bağla' }).textContent).toBe('ESC');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Axtarış (Ctrl+K)' }));
  });

  it('keeps focus inside the overlay (Tab wraps)', async () => {
    renderWithApp(<Header />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Axtarış (Ctrl+K)' }));
    const dialog = screen.getByRole('dialog', { name: 'Axtarış' });
    const quick = within(dialog).getAllByRole('link');
    quick[quick.length - 1]?.focus();
    await user.tab();
    expect(document.activeElement).toBe(within(dialog).getByLabelText('Kateqoriya'));
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(quick[quick.length - 1]);
  });

  it('marks the active section', () => {
    renderWithApp(<Header />, { route: '/hava/goyce-gulu' });
    const nav = screen.getByRole('navigation', { name: 'Əsas menyu' });
    const current = within(nav).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'true');
    expect(current.map((a) => a.textContent)).toEqual(['Havalar']);
  });

  it('has no active section on the home page', () => {
    renderWithApp(<Header />, { route: '/' });
    const nav = screen.getByRole('navigation', { name: 'Əsas menyu' });
    expect(within(nav).queryAllByRole('link').some((a) => a.hasAttribute('aria-current'))).toBe(false);
  });

  it('submits the search with the chosen category', async () => {
    renderWithApp(<Header />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Axtarış (Ctrl+K)' }));
    const form = within(screen.getByRole('dialog', { name: 'Axtarış' })).getByRole('search');
    await user.selectOptions(within(form).getByLabelText('Kateqoriya'), 'hava');
    await user.type(within(form).getByLabelText('Axtarış'), 'Göyçə gülü{Enter}');
    expect(screen.getByTestId('location').textContent).toBe('/axtaris?q=G%C3%B6y%C3%A7%C9%99+g%C3%BCl%C3%BC&type=hava');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers exactly the 7 TZ search categories plus «Hamısı»', async () => {
    renderWithApp(<Header />);
    await userEvent.click(screen.getByRole('button', { name: 'Axtarış (Ctrl+K)' }));
    const form = within(screen.getByRole('dialog', { name: 'Axtarış' })).getByRole('search');
    const options = within(form).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Hamısı', 'Aşıq', 'Hava', 'Şeir', 'Kitab', 'Məqalə', 'Mühit', 'Yer adı']);
  });

  it('ignores an empty search', async () => {
    renderWithApp(<Header />, { route: '/ashiqlar' });
    await userEvent.click(screen.getByRole('button', { name: 'Axtarış (Ctrl+K)' }));
    const form = within(screen.getByRole('dialog', { name: 'Axtarış' })).getByRole('search');
    await userEvent.type(within(form).getByLabelText('Axtarış'), '   {Enter}');
    expect(screen.getByTestId('location').textContent).toBe('/ashiqlar');
  });

  it('opens the mobile menu, closes it with Escape and returns focus', async () => {
    renderWithApp(<Header />);
    const user = userEvent.setup();
    const burger = screen.getByRole('button', { name: 'Menyunu aç' });
    await user.click(burger);
    const dialog = screen.getByRole('dialog', { name: 'Menyu' });
    expect(burger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Menyunu bağla' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(burger);
  });

  it('closes the mobile menu after navigation', async () => {
    renderWithApp(<Header />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Menyunu aç' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('link', { name: 'Qoşma' }));
    expect(screen.getByTestId('location').textContent).toBe('/seirler?genre=qosma');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the closed map as «Tezliklə», not as a link', () => {
    renderWithApp(<Header />);
    const nav = screen.getByRole('navigation', { name: 'Əsas menyu' });
    expect(within(nav).queryByRole('link', { name: /İnteraktiv xəritə/ })).toBeNull();
    expect(within(nav).getByText('İnteraktiv xəritə').closest('[aria-disabled="true"]')).toBeTruthy();
  });
});

describe('Footer', () => {
  it('has © with the brand name and the credit from brand.ts', () => {
    renderWithApp(<Footer />);
    expect(screen.getByText(`© 2026 ${brand.name}`)).toBeTruthy();
    const name = screen.getByText(brand.credit.name);
    expect(name.className).toBe('credit-name');
    const credit = name.parentElement;
    expect(credit?.className).toBe('credit');
    expect(credit?.textContent).toBe('Developed by Ganjali Imanov');
    expect(within(credit as HTMLElement).queryByRole('link')).toBeNull();
    expect(screen.getByRole('link', { name: 'İstifadə şərtləri · Məxfilik siyasəti' }).getAttribute('href')).toBe('/haqqinda/huquq');
  });
});
