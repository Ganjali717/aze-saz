import { expect, it } from 'vitest';
import { wordDiff } from './wordDiff';

const text = (was: string, now: string) => wordDiff(was, now).map((p) => (p.kind === 'same' ? p.text : p.kind === 'old' ? `[-${p.text}-]` : `[+${p.text}+]`)).join('');

it('marks the changed words only', () => {
  expect(text('Aşıq Ələsgər Göyçədə doğulub', 'Aşıq Ələsgər Ağkilsədə doğulub')).toBe('Aşıq Ələsgər [-Göyçədə-][+Ağkilsədə+] doğulub');
  expect(text('bir iki üç', 'bir üç dörd')).toBe('bir [-iki -]üç[+ dörd+]');
  expect(text('eyni', 'eyni')).toBe('eyni');
  expect(text('', 'yeni')).toBe('[+yeni+]');
  expect(text('köhnə', '')).toBe('[-köhnə-]');
});

it('gives back both texts, also for a long one', () => {
  const was = Array.from({ length: 3000 }, (_, i) => `söz${String(i)}`).join(' ');
  const now = Array.from({ length: 3000 }, (_, i) => `ayrı${String(i)}`).join('\n');
  const p = wordDiff(was, now);
  expect(p.filter((x) => x.kind !== 'new').map((x) => x.text).join('')).toBe(was);
  expect(p.filter((x) => x.kind !== 'old').map((x) => x.text).join('')).toBe(now);
});
