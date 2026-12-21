// EM (2026-12-21, «название в логотипе»): the brand strings live only in
// brand.ts; «Göyçə Aşıq Mühiti» (TZ v2) is shown only in the topbar, and the
// logo, titles, © and manifest say «Göyçə Aşıq Məktəbi».
import { describe, expect, it } from 'vitest';
import { az } from '../i18n/az';
import { brand } from './brand';

const sources = import.meta.glob<string>(
  ['/src/**/*.{ts,tsx,css,json,html}', '/index.html', '/vite.config.ts', '/vite/**/*.ts', '!/src/**/*.test.{ts,tsx}', '!/src/test/**', '!/src/i18n/prototype-exceptions.json'],
  { query: '?raw', import: 'default', eager: true },
);

describe('brand strings', () => {
  it('are the EM values', () => {
    expect(brand.name).toBe('Göyçə Aşıq Məktəbi');
    expect(brand.tagline).toBe('SÖZ · SAZ · YADDAŞ');
    expect(brand.fullName).toBe('Göyçə Aşıq Mühiti — Mədəni İrs Portalı');
  });

  it('are written only in brand.ts', () => {
    const offenders = Object.entries(sources)
      .filter(([path, text]) => !path.endsWith('/src/config/brand.ts') && /Göyçə Aşıq (Mühiti|Məktəbi)|SÖZ · SAZ · YADDAŞ/.test(text))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('the hero names the environment, as TZ v2 §2 says', () => {
    expect(`${az['home.hero.titleBefore']}${az['home.hero.titleEm']}${az['home.hero.titleAfter']}`).toBe('Göyçə aşıq mühiti irsini kəşf edin');
  });
});
