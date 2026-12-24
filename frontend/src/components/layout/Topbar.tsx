import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { brand } from '../../config/brand';
import { features } from '../../config/features';
import { useSite } from '../../api/site';
import { pick, type TopbarDoc } from '../../features/nav/applyMenu';
import { useI18n } from '../../i18n/context';
import { NavTo } from './SubLink';

export function Topbar() {
  const { t, lang, setLang } = useI18n();
  const links = (useSite()?.extra.topbar as TopbarDoc | undefined)?.links;
  return (
    <div className="topbar">
      <div className="wrap topbar-in">
        <span className="topbar-name">{useSite()?.general?.topline ?? brand.fullName}</span>
        <div className="topbar-right">
          <nav className="top-links" aria-label={brand.name}>
            {links?.length ? (
              links.map((l) => (
                <NavTo key={l.to} to={l.to}>
                  {pick(l.label, lang)}
                </NavTo>
              ))
            ) : (
              <>
                <Link to={paths.about('teqdim')}>{t('top.submit')}</Link>
                <Link to={paths.about('elaqe')}>{t('top.contact')}</Link>
              </>
            )}
            <Link to={paths.cmsLogin()}>{t('top.cms')}</Link>
          </nav>
          <div className="lang" role="group" aria-label={t('top.langLabel')}>
            {features.languages.map((l) => (
              <button
                key={l}
                type="button"
                className={l === lang ? 'on' : undefined}
                aria-pressed={l === lang}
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
