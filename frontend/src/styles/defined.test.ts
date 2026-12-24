import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// A variable nobody defined is no error in CSS: the colour is just gone
// (a white button on white). So every var(--…) without a fallback must have
// a definition in some style sheet.
it('every CSS variable in use is defined', () => {
  const css = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join('src', f), 'utf8')).join('\n');
  const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const missing = [...css.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]).filter((v) => !defined.has(v));
  expect([...new Set(missing)]).toEqual([]);
});
