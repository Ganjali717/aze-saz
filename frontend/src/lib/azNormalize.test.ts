import { describe, expect, it } from 'vitest';
import caseVectors from '../../../testdata/az/case.json';
import foldVectors from '../../../testdata/az/fold.json';
import { azFold, azLower, azUpper, highlight } from './azNormalize';

// Shared with the Go tests (backend/internal/search): both implementations
// must give the same answers.
describe('azNormalize (testdata/az)', () => {
  it.each(caseVectors)('case: $input', ({ input, upper, lower }) => {
    expect(azUpper(input)).toBe(upper);
    expect(azLower(input)).toBe(lower);
  });
  it.each(foldVectors)('fold: $input', ({ input, fold }) => {
    expect(azFold(input)).toBe(fold);
  });
});

describe('highlight', () => {
  const marked = (text: string, q: string) =>
    highlight(text, q)
      .filter((p) => p.match)
      .map((p) => p.text);

  it('finds folded matches and keeps the original letters', () => {
    expect(marked('Qoşma — Göyçə gülü', 'qosma')).toEqual(['Qoşma']);
    expect(marked('Göyçə gülü', 'GÖYÇƏ')).toEqual(['Göyçə']);
    expect(marked('İsmayıl və Ismayil', 'ismayil')).toEqual(['İsmayıl', 'Ismayil']);
  });

  it('matches across collapsed spaces and keeps text intact', () => {
    const parts = highlight('Yanıq   Kərəmi havası', 'yaniq keremi');
    expect(parts.map((p) => p.text).join('')).toBe('Yanıq   Kərəmi havası');
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['Yanıq   Kərəmi']);
  });

  it('returns the text unmarked for an empty query or no match', () => {
    expect(highlight('Ruhani', '')).toEqual([{ text: 'Ruhani', match: false }]);
    expect(highlight('Ruhani', 'xyz')).toEqual([{ text: 'Ruhani', match: false }]);
  });
});
