export interface Theme {
  preset: string;
  colors: Record<string, string>;
  fonts: { heading: string; body: string };
  size: number;
  radius: number;
}

export interface ThemeRules {
  colors: Record<string, string>;
  fonts: Record<string, string>;
  pairs: { text: string; on: string; min: number }[];
}

export const STANDARD: Theme = { preset: 'goyce', colors: {}, fonts: { heading: 'cormorant', body: 'inter' }, size: 16, radius: 14 };

/** Ready palettes of mockup A21; what one does not name stays as built in. */
export const PRESETS: { id: string; colors: Record<string, string> }[] = [
  { id: 'goyce', colors: {} },
  { id: 'yumsaq', colors: { night: '#1f2a28', teal: '#34514b', teal2: '#3d5d56', gold: '#b18f55', gold2: '#dcc08c', pom: '#7d3a37', pom2: '#8c4642', link: '#7d3a37', paper: '#f6f5f2', parch: '#eeece7', parch2: '#e3e0d9', line: '#d8d4cb', card: '#fcfbf9', ink: '#26231f', ink2: '#403b34' } },
  { id: 'gece', colors: { night: '#0d1413', teal: '#1d332f', teal2: '#264540', gold: '#d9b36a', gold2: '#e2c48a', pom: '#963532', pom2: '#a5423e', link: '#eb9a91', paper: '#141b1a', parch: '#1a2322', parch2: '#25302e', line: '#34413e', card: '#1b2524', ink: '#f1ece2', ink2: '#d6cfc1', muted: '#b9b2a4', ok: '#8fc3a2' } },
  { id: 'nar', colors: { night: '#2a1513', teal: '#5b2523', teal2: '#6b2f2c', gold: '#c6963c', gold2: '#e2b968', pom: '#8f2d2a', pom2: '#a03833', link: '#8f2d2a', paper: '#fdf9f6', parch: '#f6ede8', parch2: '#ecdfd8', line: '#e2d2c9' } },
];

export const full = (t: Theme, rules: ThemeRules): Record<string, string> => ({ ...rules.colors, ...t.colors });

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The pairs that cannot be read; the server refuses the same ones. */
export const badPairs = (t: Theme, rules: ThemeRules) => {
  const c = full(t, rules);
  return rules.pairs.map((p) => ({ ...p, ratio: contrast(c[p.text] ?? '#000000', c[p.on] ?? '#ffffff') })).filter((p) => p.ratio < p.min);
};

/** What /theme.css would say. */
export function themeVars(t: Theme, rules: ThemeRules): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(full(t, rules))) out[`--${k}`] = v;
  out['--serif'] = rules.fonts[t.fonts.heading] ?? '';
  out['--sans'] = rules.fonts[t.fonts.body] ?? '';
  out['--text-scale'] = `${String((t.size / 16) * 100)}%`;
  out['--r'] = `${String(t.radius)}px`;
  return out;
}
