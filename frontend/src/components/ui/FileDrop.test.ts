import { describe, expect, it } from 'vitest';
import { fits, sizeText, typeOf } from './fileDropRules';

describe('file rules', () => {
  const file = (name: string, type = '') => ({ name, type });
  it('takes a file by extension or by type', () => {
    expect(fits(file('a.CSV', 'application/vnd.ms-excel'), '.csv,text/csv')).toBe(true);
    expect(fits(file('a', 'audio/ogg'), 'audio/*,.pdf')).toBe(true);
    expect(fits(file('a.pdf.exe', 'application/x-msdownload'), 'audio/*,.pdf')).toBe(false);
    expect(fits(file('a.svg', 'image/svg+xml'), 'image/jpeg,image/png')).toBe(false);
  });
  it('writes sizes', () => {
    expect([500, 640 * 1024, 5 * 2 ** 20, 1.24 * 2 ** 30, 2 ** 31].map(sizeText)).toEqual(['500 B', '640 KB', '5 MB', '1,2 GB', '2 GB']);
  });
  it('knows the kind of a file', () => {
    expect([typeOf(file('a.opus')), typeOf(file('x', 'video/mp4')), typeOf(file('a.webp')), typeOf(file('a.pdf'))]).toEqual(['audio', 'video', 'image', 'doc']);
  });
});
