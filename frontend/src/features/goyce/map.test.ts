import { describe, expect, it } from 'vitest';
import { LAKE, project } from './mapShape';

describe('the sketch map', () => {
  it('puts north up and east to the right', () => {
    const north = project(40.6, 45.3);
    const south = project(40.2, 45.3);
    const east = project(40.2, 45.7);
    expect(north && south && north.y < south.y).toBe(true);
    expect(south && east && south.x < east.x).toBe(true);
  });
  it('leaves out what is not in the frame', () => {
    expect(project(40.4, 49.8)).toBeNull();
    expect(LAKE).toMatch(/^M\d+ \d+ Q/);
  });
});
