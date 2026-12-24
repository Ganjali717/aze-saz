import { expect, it } from 'vitest';
import { cite } from './cite';

it('cites what is known', () => {
  expect(cite({ authors: ['Müəllif A.', 'Müəllif B.'], year: 1999, title: 'Aşıq sənəti' })).toBe('Müəllif A., Müəllif B. (1999). Aşıq sənəti.');
  expect(cite({ authors: [], year: null, title: 'Aşıq sənəti' })).toBe('(n.d.). Aşıq sənəti.');
});
