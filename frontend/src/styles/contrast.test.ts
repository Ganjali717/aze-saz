// WCAG AA (4.5:1 for normal text) for the muted text colours, read straight
// from the stylesheets so a token change cannot silently break contrast.
import { describe, expect, it } from 'vitest';
import layout from '../components/layout/layout.css?raw';
import ui from '../components/ui/ui.css?raw';
import tokens from './tokens.css?raw';

function token(name: string): string {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokens);
  if (!m?.[1]) throw new Error(`token --${name} not found`);
  return m[1];
}

function ruleColor(selector: string): string {
  const block = new RegExp(`${selector.replace('.', '\\.')}\\s*{([^}]*)}`).exec(layout)?.[1];
  const m = block && /(?:^|\s)color:\s*(#[0-9a-f]{6})/i.exec(block);
  if (!m?.[1]) throw new Error(`color of ${selector} not found`);
  return m[1];
}

// Resolves `#rrggbb` or `var(--token)`.
function colour(v: string): string {
  const m = /var\(--([\w-]+)\)/.exec(v);
  return m?.[1] ? token(m[1]) : v;
}

// [text, background] of a `.badge.<tone>` rule in ui.css.
function badge(tone: string): [string, string] {
  const block = new RegExp(`\\.badge\\.${tone}\\s*{([^}]*)}`).exec(ui)?.[1] ?? '';
  const bg = /background:\s*([^;]+);/.exec(block)?.[1];
  const fg = /(?:^|\s)color:\s*([^;]+);/.exec(block)?.[1];
  if (!bg || !fg) throw new Error(`badge ${tone} not found`);
  return [colour(fg.trim()), colour(bg.trim())];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('text contrast (WCAG AA)', () => {
  it.each(['paper', 'parch', 'parch2'])('--muted on --%s', (bg) => {
    expect(contrast(token('muted'), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['.credit', '.credit-name', '.site-footer'])('%s on --night', (sel) => {
    expect(contrast(ruleColor(sel), token('night'))).toBeGreaterThanOrEqual(4.5);
  });

  it('.badge.draft text on --paper', () => {
    const block = /\.badge\.draft\s*{([^}]*)}/.exec(ui)?.[1] ?? '';
    const fg = /(?:^|\s)color:\s*(#[0-9a-f]{6})/i.exec(block)?.[1];
    expect(fg).toBeTruthy();
    expect(contrast(fg as string, token('paper'))).toBeGreaterThanOrEqual(4.5);
  });

  it('.badge.draft in the dark page header', () => {
    expect(ui).toMatch(/\.phead \.badge\.draft\s*{\s*color: var\(--gold2\)/);
    expect(contrast(token('gold2'), token('night'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['ok', 'warn', 'pom', 'sample'])('.badge.%s text on its tint', (tone) => {
    const [fg, bg] = badge(tone);
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('computes the reference values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
});
