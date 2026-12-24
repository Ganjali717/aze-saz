import type { L10n } from '../../nav/applyMenu';
import { useI18n } from '../../../i18n/context';

export type FormLang = 'az' | 'en' | 'ru';

/** A text in the language chosen above the form. Azerbaijani comes first:
 * without it there is nothing to translate. */
export function L10nInput({ label, value, lang, max, long, placeholder, onChange }: { label: string; value: L10n | undefined; lang: FormLang; max: number; long?: boolean; placeholder?: string; onChange: (v: L10n | undefined) => void }) {
  const { t } = useI18n();
  const v = value ?? { az: '' };
  const props = {
    value: v[lang] ?? '',
    maxLength: max,
    disabled: lang !== 'az' && !v.az.trim(),
    placeholder: lang === 'az' ? placeholder : v.az || t('cms.site.azFirst'),
    onChange: (e: { target: { value: string } }) => {
      const next = { ...v, [lang]: e.target.value };
      onChange(next.az || next.en || next.ru ? next : undefined);
    },
  };
  return (
    <label>
      {label}
      {lang !== 'az' && ` · ${lang.toUpperCase()}`}
      {long ? <textarea rows={3} {...props} /> : <input {...props} />}
    </label>
  );
}

export function LangSwitch({ lang, onLang }: { lang: FormLang; onLang: (l: FormLang) => void }) {
  const { t } = useI18n();
  return (
    <div className="cms-langs" role="group" aria-label={t('cms.tr.langs')}>
      {(['az', 'en', 'ru'] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} onClick={() => { onLang(l); }}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
