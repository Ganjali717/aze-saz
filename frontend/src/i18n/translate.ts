import { az, type MessageKey, type Messages } from './az';

// Azerbaijani words by key: the site's own, and the office's once it is open.
let original: Record<string, string> = az;

export function addWords(words: Record<string, string>): void {
  original = { ...original, ...words };
}

export const languages = ['az', 'en', 'ru'] as const;
export type Lang = (typeof languages)[number];

interface Dictionary {
  words: Partial<Messages>;
  /** Labels of API values, by «list.value». */
  names: Record<string, string>;
}

// English and Russian are loaded when they are chosen, so the Azerbaijani
// site does not carry them.
const dictionaries: Partial<Record<Lang, Dictionary>> = { az: { words: az, names: {} } };
const files = {
  en: () => import('./en').then((m) => ({ words: m.en, names: m.names })),
  ru: () => import('./ru').then((m) => ({ words: m.ru, names: m.names })),
};

export const isLoaded = (lang: Lang) => lang in dictionaries;

export async function loadLang(lang: Lang): Promise<void> {
  if (lang === 'az' || isLoaded(lang)) return;
  dictionaries[lang] = await files[lang]();
}

export function translate(lang: Lang, key: MessageKey): string {
  return dictionaries[lang]?.words[key] ?? original[key] ?? key;
}

/** «Yer» of the reference list in the chosen language; undefined: as the API
 * says it. */
export function nameOf(lang: Lang, list: string, value: string): string | undefined {
  const names = dictionaries[lang]?.names;
  return names?.[`${list}.${value}`] ?? names?.[`*.${value}`];
}

const rules: Partial<Record<Lang, Intl.PluralRules>> = {};
const order: Record<Lang, readonly Intl.LDMLPluralRule[]> = { az: ['other'], en: ['one', 'other'], ru: ['one', 'few', 'many'] };

/** The form of a word that follows the number: «1 ашуг, 2 ашуга, 5 ашугов». */
export function wordFor(lang: Lang, n: number, key: MessageKey): string {
  const forms = translate(lang, key).split('|');
  if (forms.length === 1) return forms[0] ?? '';
  const r = (rules[lang] ??= new Intl.PluralRules(lang));
  const i = order[lang].indexOf(r.select(n));
  return forms[i < 0 ? forms.length - 1 : Math.min(i, forms.length - 1)] ?? '';
}

/** The number with its word, or the sentence with {n} in it. */
export function counted(lang: Lang, n: number, key: MessageKey): string {
  const w = wordFor(lang, n, key);
  return w.includes('{n}') ? w.replace('{n}', String(n)) : `${String(n)} ${w}`;
}
