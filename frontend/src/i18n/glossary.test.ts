import { describe, expect, it } from 'vitest';
import { glossary } from './glossary';

// Every term exists in AZ/EN/RU; Russian has the forms for 2–4 and 5+
// (CLDR few/many), so «1 ашуг, 2 ашуга, 5 ашугов» can be built.
describe('glossary', () => {
  it('has every term in every language with the needed plural forms', () => {
    for (const [term, langs] of Object.entries(glossary)) {
      for (const lang of ['az', 'en', 'ru'] as const) {
        expect(langs[lang].one, `${term}.${lang}.one`).toBeTruthy();
        expect(langs[lang].other, `${term}.${lang}.other`).toBeTruthy();
      }
      if (term !== 'goyce') {
        expect(langs.ru.few, `${term}.ru.few`).toBeTruthy();
        expect(langs.ru.many, `${term}.ru.many`).toBeTruthy();
      }
    }
    const ru = new Intl.PluralRules('ru');
    const ashiq = glossary.ashiq?.ru;
    if (!ashiq) throw new Error('no ashiq');
    const form = (n: number) => ashiq[ru.select(n) as 'one'];
    expect([1, 2, 5, 21, 22, 25].map((n) => `${String(n)} ${form(n) ?? ''}`)).toEqual(['1 ашуг', '2 ашуга', '5 ашугов', '21 ашуг', '22 ашуга', '25 ашугов']);
  });
});
