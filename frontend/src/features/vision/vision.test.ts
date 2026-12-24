import { afterEach, describe, expect, it } from 'vitest';
import { applyVision, classes, PLAIN, read, setVision, storedVision } from './vision';

afterEach(() => { applyVision(null); setVision(PLAIN); });

describe('vision mode', () => {
  it('reads only what it knows', () => {
    expect(read(null)).toEqual(PLAIN);
    expect(read('{broken')).toEqual(PLAIN);
    expect(read('null')).toEqual(PLAIN);
    expect(read('{"size":9,"colour":"pink","links":"yes","still":true}')).toEqual({ ...PLAIN, still: true });
  });
  it('is classes on <html>, kept in this browser, gone when plain', () => {
    const v = { ...PLAIN, size: 2 as const, colour: 'dark' as const, blind: 'rg' as const, links: true };
    document.documentElement.classList.add('other');
    applyVision(v);
    expect([...document.documentElement.classList]).toEqual(['other', 'v-size-2', 'v-dark', 'v-rg', 'v-links']);
    applyVision(null);
    expect([...document.documentElement.classList]).toEqual(['other']);
    setVision(v);
    expect(read(localStorage.getItem('gorme'))).toEqual(v);
    expect(storedVision()).toEqual(v);
    setVision(PLAIN);
    expect(localStorage.getItem('gorme')).toBeNull();
    expect(classes(PLAIN)).toEqual([]);
  });
});
