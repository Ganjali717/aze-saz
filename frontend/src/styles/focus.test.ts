// The focus ring is for the keyboard only (EM M2.7): no ring after a mouse
// click, and a menu does not open because a link has the focus.
import { describe, expect, it } from 'vitest';
import layout from '../components/layout/layout.css?raw';
import global from './global.css?raw';

describe('focus styles', () => {
  it('draws the ring only for :focus-visible', () => {
    expect(global).toMatch(/:focus-visible\s*{\s*outline: 2px solid var\(--gold\)/);
    expect(global).toMatch(/:focus:not\(:focus-visible\)\s*{\s*outline: none;/);
  });

  // The menu opens by a key or the mouse in MainNav.tsx (e2e/header.pw.ts).
  it('never opens the menu of a section by the focus alone', () => {
    expect(layout).not.toContain('.nav-item:focus-within');
    expect(layout).not.toContain(':has(:focus-visible) .mega');
    expect(layout).toContain('.nav-item.open .mega');
  });
});
