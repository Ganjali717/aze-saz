import { describe, expect, it } from 'vitest';
import { partRange, sameFile, type Upload } from './partsUpload';

const PART = 50 * 2 ** 20;
const up = (x: Partial<Upload> = {}): Upload => ({ id: 'u', name: 'a.mp4', size: 2 * PART + 7, modified: 5, partSize: PART, parts: 3, done: [], ...x });

describe('upload in parts', () => {
  it('cuts the file without gaps', () => {
    const u = up();
    expect([1, 2, 3].map((n) => partRange(u, n))).toEqual([[0, PART], [PART, 2 * PART], [2 * PART, 2 * PART + 7]]);
  });

  it('goes on only with the very same file of the same item', () => {
    const file = { name: 'a.mp4', size: 2 * PART + 7, lastModified: 5 };
    expect(sameFile([up()], file)?.id).toBe('u');
    expect(sameFile([up()], { ...file, lastModified: 6 })).toBeUndefined();
    expect(sameFile([up()], { ...file, size: 1 })).toBeUndefined();
    expect(sameFile([up()], file, 'media-1')).toBeUndefined();
    expect(sameFile([up({ mediaId: 'media-1' })], file, 'media-1')?.id).toBe('u');
  });
});
