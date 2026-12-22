// Domain terms in one place (EM, L10N): interface strings refer to them as
// {g:ashiq}, {g:ashiq.other}, {g:hava.few} …, so a change such as «ашуг» →
// «ашыг» is one edit here. Forms follow Intl.PluralRules of the language:
// az/en one|other; ru one|few|many|other. `first` is the form for the
// first mention on a page ({g:ustad.first}). Draft —
// approval → approved by Ganjali 22.12 (docs/i18n/glossary.md).
import type { Lang } from './translate';

export type TermForms = Partial<Record<'one' | 'few' | 'many' | 'other' | 'first', string>> & { one: string; other: string };

export const glossary: Record<string, Record<Lang, TermForms>> = {
  ashiq: {
    az: { one: 'aşıq', other: 'aşıq' },
    en: { one: 'ashiq', other: 'ashiqs' },
    ru: { one: 'ашуг', few: 'ашуга', many: 'ашугов', other: 'ашуга' },
  },
  hava: {
    az: { one: 'hava', other: 'hava' },
    en: { one: 'hava', other: 'havas' },
    ru: { one: 'хава', few: 'хавы', many: 'хав', other: 'хавы' },
  },
  saz: {
    az: { one: 'saz', other: 'saz' },
    en: { one: 'saz', other: 'sazes' },
    ru: { one: 'саз', few: 'саза', many: 'сазов', other: 'саза' },
  },
  dastan: {
    az: { one: 'dastan', other: 'dastan' },
    en: { one: 'dastan', other: 'dastans' },
    ru: { one: 'дастан', few: 'дастана', many: 'дастанов', other: 'дастана' },
  },
  majlis: {
    az: { one: 'məclis', other: 'məclis' },
    en: { one: 'majlis', other: 'majlises' },
    ru: { one: 'меджлис', few: 'меджлиса', many: 'меджлисов', other: 'меджлиса' },
  },
  ustad: {
    az: { one: 'ustad', other: 'ustad' },
    en: { one: 'ustad', other: 'ustads', first: 'ustad (master)' },
    ru: { one: 'устад', few: 'устада', many: 'устадов', other: 'устада' },
  },
  apprentice: {
    az: { one: 'şagird', other: 'şagird' },
    en: { one: 'apprentice', other: 'apprentices' },
    ru: { one: 'ученик', few: 'ученика', many: 'учеников', other: 'ученика' },
  },
  poem: {
    az: { one: 'şeir', other: 'şeir' },
    en: { one: 'poem', other: 'poems' },
    ru: { one: 'стихотворение', few: 'стихотворения', many: 'стихотворений', other: 'стихотворения' },
  },
  ustadname: {
    az: { one: 'ustadnamə', other: 'ustadnamə' },
    en: { one: 'ustadname', other: 'ustadnames' },
    ru: { one: 'устаднаме', few: 'устаднаме', many: 'устаднаме', other: 'устаднаме' },
  },
  goshma: {
    az: { one: 'qoşma', other: 'qoşma' },
    en: { one: 'goshma', other: 'goshmas' },
    ru: { one: 'гошма', few: 'гошмы', many: 'гошм', other: 'гошмы' },
  },
  gerayli: {
    az: { one: 'gəraylı', other: 'gəraylı' },
    en: { one: 'gerayli', other: 'geraylis' },
    ru: { one: 'герайлы', few: 'герайлы', many: 'герайлы', other: 'герайлы' },
  },
  tajnis: {
    az: { one: 'təcnis', other: 'təcnis' },
    en: { one: 'tajnis', other: 'tajnises' },
    ru: { one: 'теджнис', few: 'теджниса', many: 'теджнисов', other: 'теджниса' },
  },
  divani: {
    az: { one: 'divani', other: 'divani' },
    en: { one: 'divani', other: 'divanis' },
    ru: { one: 'дивани', few: 'дивани', many: 'дивани', other: 'дивани' },
  },
  deyishme: {
    az: { one: 'deyişmə', other: 'deyişmə' },
    en: { one: 'deyishme (poetic contest)', other: 'deyishmes' },
    ru: { one: 'дейишме', few: 'дейишме', many: 'дейишме', other: 'дейишме' },
  },
  goyce: {
    az: { one: 'Göyçə', other: 'Göyçə' },
    en: { one: 'Goycha', other: 'Goycha' },
    ru: { one: 'Гёйча', other: 'Гёйча' },
  },
};
