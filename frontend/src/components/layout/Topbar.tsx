import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { brand } from '../../config/brand';
import { useI18n } from '../../i18n/context';
import { languages } from '../../i18n/translate';

export function Topbar() {
  const { t, lang, setLang } = useI18n();
  return (
    <div className="topbar">
      <div className="wrap topbar-in">
        <span className="topbar-name">{brand.fullName}</span>
        <div className="topbar-right">
          <nav className="top-links" aria-label={brand.name}>
            <Link to={paths.about('teqdim')}>{t('top.submit')}</Link>
            <Link to={paths.about('elaqe')}>{t('top.contact')}</Link>
            <Link to={paths.cms()}>{t('top.cms')}</Link>
          </nav>
          <div className="lang" role="group" aria-label={t('top.langLabel')}>
            {languages.map((l) => (
              <button
                key={l}
                type="button"
                className={l === lang ? 'on' : undefined}
                aria-pressed={l === lang}
                title={l === 'az' ? undefined : t('top.langPending')}
                onClick={() => {
                  setLang(l);
                }}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
