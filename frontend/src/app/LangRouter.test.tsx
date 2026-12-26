import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useI18n } from '../i18n/context';
import { loadLang } from '../i18n/translate';
import { LangRouter } from './LangRouter';

function Page({ name }: { name: string }) {
  const { t, setLang } = useI18n();
  const navigate = useNavigate();
  return (
    <>
      <h1>{name}: {t('nav.poems')}</h1>
      <input aria-label="typed" />
      <Link to="/">home</Link>
      <Link to="/havalar?group=1">list</Link>
      <Link to="/cms/login">office</Link>
      <button type="button" onClick={() => { setLang('ru'); }}>RU</button>
      <button type="button" onClick={() => { setLang('az'); }}>AZ</button>
      <button type="button" onClick={() => { void navigate('/cms/login'); }}>go to the office</button>
    </>
  );
}
const here = () => window.location.pathname + window.location.search;
const onLang = vi.fn();
const open = (at: string) => {
  window.history.replaceState(null, '', at);
  render(
    <LangRouter onLang={onLang}>
      <Routes>
        <Route path="/" element={<Page name="home" />} />
        <Route path="/havalar" element={<Page name="list" />} />
        <Route path="/cms/login" element={<Page name="office" />} />
        <Route path="*" element={<p>404</p>} />
      </Routes>
    </LangRouter>,
  );
};
beforeEach(async () => { await loadLang('ru'); });
afterEach(() => {
  onLang.mockClear();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

it('keeps the page, its filters and what is typed when the language changes', async () => {
  open('/havalar?group=1');
  expect(screen.getByRole('heading').textContent).toBe('list: Şeirlər');
  await userEvent.type(screen.getByLabelText('typed'), 'salam');
  await userEvent.click(screen.getByRole('button', { name: 'RU' }));
  expect(await screen.findByRole('heading', { name: 'list: Стихи' })).toBeTruthy();
  expect(here()).toBe('/ru/havalar?group=1');
  expect(screen.getByLabelText<HTMLInputElement>('typed').value).toBe('salam');
  expect(onLang.mock.calls).toEqual([['ru']]);
  await userEvent.click(screen.getByRole('button', { name: 'AZ' }));
  expect(await screen.findByRole('heading', { name: 'list: Şeirlər' })).toBeTruthy();
  expect(here()).toBe('/havalar?group=1');
});

it('links stay in the language, but for the office', async () => {
  open('/ru');
  const to = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
  expect([to('home'), to('list'), to('office')]).toEqual(['/ru', '/ru/havalar?group=1', '/cms/login']);
  await userEvent.click(screen.getByRole('link', { name: 'list' }));
  expect(here()).toBe('/ru/havalar?group=1');
  await userEvent.click(screen.getByRole('button', { name: 'go to the office' }));
  expect(here()).toBe('/cms/login');
  expect(await screen.findByRole('heading', { name: 'office: Şeirlər' })).toBeTruthy();
});

it('Back into another language changes the words too', async () => {
  open('/ru/havalar');
  await userEvent.click(screen.getByRole('link', { name: 'office' }));
  expect(onLang).toHaveBeenLastCalledWith('az');
  act(() => { window.history.back(); });
  expect(await screen.findByRole('heading', { name: 'list: Стихи' })).toBeTruthy();
  expect(onLang).toHaveBeenLastCalledWith('ru');
});
