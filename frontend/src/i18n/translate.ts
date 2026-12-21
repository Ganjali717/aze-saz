import { az, type MessageKey, type Messages } from './az';
import { en } from './en';
import { ru } from './ru';

export const languages = ['az', 'en', 'ru'] as const;
export type Lang = (typeof languages)[number];

const dictionaries: Record<Lang, Partial<Messages>> = { az, en, ru };

export function translate(lang: Lang, key: MessageKey): string {
  return dictionaries[lang][key] ?? az[key];
}
