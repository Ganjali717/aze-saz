import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiGet, setApiLang } from '../api/client';
import { mockApi } from '../test/mockApi';
import { az } from './az';
import { inLang, splitLang } from './address';
import { chosenLang, rememberLang, rightAddress } from './chosen';
import { useI18n } from './context';
import { en, names as enNames } from './en';
import { I18nProvider } from './I18nProvider';
import { ru, names as ruNames } from './ru';
import { counted, loadLang } from './translate';
import { render } from '@testing-library/react';

const site = (Object.keys(az) as (keyof typeof az)[]).filter((k) => !k.startsWith('cms.'));
const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();

describe.each([
  ['en', en, 2],
  ['ru', ru, 3],
] as const)('%s', (lang, words, forms) => {
  it('has every string of the public site', () => {
    expect(site.filter((k) => !words[k])).toEqual([]);
  });
  it('keeps the placeholders and has all the forms after a number', () => {
    for (const k of site) {
      const list = (words[k] ?? '').split('|');
      expect([1, forms], k).toContain(list.length);
      for (const f of list) expect(holes(f), k).toEqual(holes(az[k]));
    }
  });
  it('has no Azerbaijani letters, but for names of works and letters', () => {
    // The name of a hava stays as it is (docs/i18n/glossary.md).
    const kept = /^(form\.relatedPlaceholder|search\.(lead|hint)|home\.search\.note|ashiqs\.sortNote)$/;
    expect(site.filter((k) => /[əğışİ]/i.test((words[k] ?? '').replace(/i|I/g, '')) && !kept.test(k))).toEqual([]);
  });
  it('says numbers', async () => {
    await loadLang(lang);
    const said = [0, 1, 2, 5, 21, 22].map((n) => counted(lang, n, 'home.lead.ashiqs'));
    expect(said).toEqual(lang === 'en' ? ['0 ashiqs', '1 ashiq', '2 ashiqs', '5 ashiqs', '21 ashiqs', '22 ashiqs'] : ['0 ашугов', '1 ашуг', '2 ашуга', '5 ашугов', '21 ашуг', '22 ашуга']);
    expect(counted(lang, 2, 'home.map.all')).toBe(lang === 'en' ? 'Explore 2 villages' : 'Открыть 2 села');
  });
});

describe('the language of the visitor', () => {
  afterEach(() => {
    localStorage.clear();
    setApiLang('az');
    vi.unstubAllGlobals();
  });
  it('is in the address; the CMS is Azerbaijani', () => {
    const at = (pathname: string) => chosenLang({ pathname });
    expect(['/', '/havalar', '/en', '/ru/havalar', '/entry', '/rus', '/de/havalar', '/cms/material', '/ru/cms'].map(at)).toEqual(['az', 'az', 'en', 'ru', 'az', 'az', 'az', 'az', 'az']);
    for (const l of ['az', 'en', 'ru'] as const) for (const p of ['/', '/hava/goyce-gulu']) expect(splitLang(inLang(l, p))).toEqual({ lang: l, rest: p });
    expect(inLang('ru', '/')).toBe('/ru');
  });
  it('sends the old links and the bare address on', () => {
    const at = (pathname: string, search = '', hash = '') => rightAddress({ pathname, search, hash });
    expect(at('/havalar', '?lang=ru&group=1', '#a')).toBe('/ru/havalar?group=1#a');
    expect(at('/', '?lang=en')).toBe('/en');
    expect(at('/ru/havalar', '?lang=az')).toBe('/havalar');
    expect(at('/ru/cms/material', '?q=1')).toBe('/cms/material?q=1');
    for (const [p, s] of [['/', ''], ['/ru', ''], ['/havalar', '?lang=de'], ['/cms', '?lang=ru']] as const) expect(at(p, s)).toBeNull();
    rememberLang('ru');
    expect(at('/')).toBe('/ru');
    expect(at('/havalar')).toBeNull(); // a link shows what it says
  });
  it('is asked of the API too', async () => {
    const calls = mockApi({ '/havas': {}, '/havas?lang=en': {}, '/havas?group=1&lang=en': {}, '/cms/items': {} });
    await apiGet('/havas');
    setApiLang('en');
    await apiGet('/havas');
    await apiGet('/havas?group=1');
    await apiGet('/cms/items');
    expect(calls).toEqual(['/havas', '/havas?lang=en', '/havas?group=1&lang=en', '/cms/items']);
  });
  it('changes on the page once the words are here', async () => {
    function Probe() {
      const { t, setLang } = useI18n();
      return <button type="button" onClick={() => { setLang('ru'); }}>{t('nav.poems')}</button>;
    }
    const onLang = vi.fn();
    render(<I18nProvider onLang={onLang}><Probe /></I18nProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Şeirlər' }));
    expect(await screen.findByRole('button', { name: 'Стихи' })).toBeTruthy();
    expect(onLang).toHaveBeenCalledWith('ru');
    expect(document.documentElement.lang).toBe('ru');
  });
  it('names the same API values in both languages', () => {
    expect(Object.keys(enNames)).toEqual(Object.keys(ruNames));
  });
});
