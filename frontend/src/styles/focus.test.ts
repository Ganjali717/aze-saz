// The focus ring is for the keyboard only (EM M2.7): no ring after a mouse
// click, and the mega menu does not stay open on a clicked link.
import { describe, expect, it } from 'vitest';
import layout from '../components/layout/layout.css?raw';
import global from './global.css?raw';

describe('focus styles', () => {
  it('draws the ring only for :focus-visible', () => {
    expect(global).toMatch(/:focus-visible\s*{\s*outline: 2px solid var\(--gold\)/);
    expect(global).toMatch(/:focus:not\(:focus-visible\)\s*{\s*outline: none;/);
  });

  it('opens the mega menu on hover or keyboard focus, not on any focus', () => {
    expect(layout).not.toContain('.nav-item:focus-within');
    expect(layout).toContain('.nav-item:has(:focus-visible) .mega');
  });
});
