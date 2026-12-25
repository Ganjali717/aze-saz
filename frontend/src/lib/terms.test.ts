import { expect, it } from 'vitest';
import { term } from './terms';

it('values of the records in the language of the site', () => {
  expect(term('XIX–XX əsr', 'az')).toBe('XIX–XX əsr');
  expect(term('XIX–XX əsr', 'ru')).toBe('XIX–XX вв.');
  expect(term('XIX əsr', 'ru')).toBe('XIX в.');
  expect(term('XVIII–XXI əsr', 'en')).toBe('18th–21st centuries');
  expect(term('XX əsr', 'en')).toBe('20th century');
  expect(term('aşıq təsnifi', 'ru')).toBe('ашугский тасниф');
  expect(term('Qrup II', 'en')).toBe('Group II');
  expect(term('Göyçə', 'ru')).toBe('Göyçə');
});
