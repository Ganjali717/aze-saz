import { useSyncExternalStore } from 'react';

// Vision mode (mockup S24Gorme): the reader's own size, colours and calm.
// Kept in this browser only. It works as classes on <html>, which change the
// tokens (vision.css), so no component knows about it.
export interface Vision {
  size: 0 | 1 | 2 | 3;
  colour: 'normal' | 'contrast' | 'dark' | 'grey';
  blind: 'none' | 'rg' | 'by';
  links: boolean;
  font: boolean;
  space: boolean;
  still: boolean;
  focus: boolean;
}

export const PLAIN: Vision = { size: 0, colour: 'normal', blind: 'none', links: false, font: false, space: false, still: false, focus: false };
export const SWITCHES = ['links', 'font', 'space', 'still', 'focus'] as const;
export const COLOURS = ['normal', 'contrast', 'dark', 'grey'] as const;
export const BLIND = ['none', 'rg', 'by'] as const;
const KEY = 'gorme';

/** What was stored, field by field: anything unknown is the plain value. */
export function read(raw: string | null): Vision {
  let v: Partial<Record<keyof Vision, unknown>> = {};
  try {
    const x: unknown = JSON.parse(raw ?? '{}');
    if (x && typeof x === 'object') v = x;
  } catch {
    // Not ours or cut off: the plain page.
  }
  const out = { ...PLAIN };
  if (v.size === 1 || v.size === 2 || v.size === 3) out.size = v.size;
  out.colour = COLOURS.find((c) => c === v.colour) ?? 'normal';
  out.blind = BLIND.find((c) => c === v.blind) ?? 'none';
  for (const s of SWITCHES) out[s] = v[s] === true;
  return out;
}

export function classes(v: Vision): string[] {
  return [v.size > 0 && `v-size-${String(v.size)}`, v.colour !== 'normal' && `v-${v.colour}`, v.blind !== 'none' && `v-${v.blind}`, ...SWITCHES.map((s) => v[s] && `v-${s}`)].filter((c): c is string => c !== false);
}

function stored(): Vision {
  try {
    return read(window.localStorage.getItem(KEY));
  } catch {
    return PLAIN; // storage is closed (private window)
  }
}

let now = stored();
const listeners = new Set<() => void>();

export function setVision(v: Vision): void {
  now = v;
  try {
    if (classes(v).length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // Works until the tab is closed.
  }
  listeners.forEach((f) => { f(); });
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
export const useVision = () => useSyncExternalStore(subscribe, () => now);

/** Puts the classes on <html>; the CMS has its own colours and gets none. */
export function applyVision(v: Vision | null): void {
  const root = document.documentElement;
  for (const c of [...root.classList]) if (c.startsWith('v-')) root.classList.remove(c);
  if (v) root.classList.add(...classes(v));
}
export const storedVision = () => now;
