import { features } from '../../config/features';
import { useI18n } from '../../i18n/context';

/** «AZ · EN · RU»: only the languages that have their texts. */
export function LangSwitch() {
  const { t, lang, setLang } = useI18n();
  return (
    <div className="lang" role="group" aria-label={t('top.langLabel')}>
      {features.languages.map((l) => (
        <button key={l} type="button" aria-pressed={l === lang} onClick={() => { setLang(l); }}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
