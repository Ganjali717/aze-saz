import { describe, expect, it, vi } from 'vitest';
import instruments from '../../../../backend/internal/seed/data/instruments.json';
import { hasWebGL, HOTSPOTS, isPart, isWeak, PARTS, VIEWS } from './parts';

describe('the parts of the saz', () => {
  it('are the parts the API has, each with a place on the picture and on the model', () => {
    const list = instruments as unknown as { slug: string; parts: { key: string }[] }[];
    const keys = list.find((i) => i.slug === 'saz')?.parts.map((p) => p.key) ?? [];
    expect([...keys].sort()).toEqual([...PARTS].sort());
    for (const k of PARTS) {
      expect(HOTSPOTS[k].x, k).toBeLessThanOrEqual(100);
      const [, y] = VIEWS[k].mark;
      expect(y, k).toBeGreaterThan(0);
      expect(y, k).toBeLessThan(10);
    }
    // From the pegs down to the bridge, as on a real saz.
    const height = (k: (typeof PARTS)[number]) => VIEWS[k].mark[1];
    expect(height('qulaq')).toBeGreaterThan(height('perde'));
    expect(height('perde')).toBeGreaterThan(height('qapaq'));
    expect(height('qapaq')).toBeGreaterThan(height('xerek'));
  });
  it('knows no other part', () => {
    expect(isPart('qol')).toBe(true);
    expect(isPart('mizrab')).toBe(false);
  });
});

describe('where the picture stays', () => {
  it('small and old devices, and saved traffic', () => {
    expect(isWeak({})).toBe(false); // Safari tells nothing
    expect(isWeak({ deviceMemory: 8, hardwareConcurrency: 2 })).toBe(false);
    expect(isWeak({ deviceMemory: 1, hardwareConcurrency: 4 })).toBe(true);
    expect(isWeak({ deviceMemory: 8, connection: { saveData: true } })).toBe(true);
  });
  it('no WebGL, or a browser that throws', () => {
    const get = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    get.mockReturnValue(null);
    expect(hasWebGL()).toBe(false);
    get.mockImplementation(() => { throw new Error('blocked'); });
    expect(hasWebGL()).toBe(false);
    get.mockRestore();
  });
});
