import { describe, expect, it } from 'vitest';
import { sourceLabel } from './sourceLabel';

describe('sourceLabel', () => {
  it('drops the scheme and decodes the path', () => {
    expect(sourceLabel('https://az.wikipedia.org/w/index.php?title=G%C3%B6y%C3%A7%C9%99_mahal%C4%B1&oldid=1')).toBe('az.wikipedia.org/w/index.php?title=Göyçə_mahalı&oldid=1');
    expect(sourceLabel('https://ashygart.musigi-dunya.az/')).toBe('ashygart.musigi-dunya.az');
    expect(sourceLabel('not a url')).toBe('not a url');
  });
});
