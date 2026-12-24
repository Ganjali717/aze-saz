import { features } from '../../config/features';
import { useI18n } from '../../i18n/context';
import type { Lang } from '../../i18n/translate';

/** «AZ · EN · RU» (mockup V2Home); on a phone one round button with the list
 * of the system (mockup M01). CSS shows one of the two. */
export function LangSwitch() {
  const { t, lang, setLang } = useI18n();
  return (
    <>
      <div className="lang" role="group" aria-label={t('top.langLabel')}>
        {features.languages.map((l) => (
          <button key={l} type="button" aria-pressed={l === lang} onClick={() => { setLang(l); }}>
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      <select className="lang-one" aria-label={t('top.langLabel')} value={lang} onChange={(e) => { setLang(e.target.value as Lang); }}>
        {features.languages.map((l) => (
          <option key={l} value={l}>
            {l.toUpperCase()}
          </option>
        ))}
      </select>
    </>
  );
}
