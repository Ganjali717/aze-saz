import { createContext, useContext } from 'react';
import type { MessageKey } from './az';
import type { Lang } from './translate';

export interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey) => string;
  /** A number with its word: «5 ашугов». */
  tn: (n: number, key: MessageKey) => string;
  /** The word alone, in the form the number asks for. */
  word: (n: number, key: MessageKey) => string;
  /** The label of an API value in this language, if there is one. */
  nameOf: (list: string, value: string) => string | undefined;
}

export const I18nContext = createContext<I18nValue | null>(null);

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error('useI18n must be used inside <I18nProvider>');
  }
  return value;
}
