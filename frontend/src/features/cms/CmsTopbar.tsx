import { Link } from 'react-router-dom';
import logoUrl from '../../assets/brand/logo-mark.svg';
import { paths } from '../../app/paths';
import { features } from '../../config/features';
import { useI18n } from '../../i18n/context';
import type { Principal } from './api';

interface Props {
  user: Principal;
  drawer: boolean;
  menuOpen: boolean;
  onMenu: () => void;
  onSearch: () => void;
  onLogout: () => void;
}

// The CMS top bar (48–56 px): mark + «Redaksiya», Ctrl+K search, a link to the
// site in a new tab, the language and the user menu. Not the public header.
export function CmsTopbar({ user, drawer, menuOpen, onMenu, onSearch, onLogout }: Props) {
  const { t, lang, setLang } = useI18n();
  return (
    <header className="cms-top">
      {drawer && (
        <button type="button" className="cms-burger" aria-label={t('cms.menu')} aria-expanded={menuOpen} aria-controls="cms-side" onClick={onMenu}>
          <span aria-hidden="true">☰</span>
        </button>
      )}
      <Link to={`${paths.cms()}/panel`} className="cms-brand">
        <img src={logoUrl} alt="" width="28" height="28" />
        <span>{t('cms.brand')}</span>
      </Link>
      <button type="button" className="cms-find" onClick={onSearch} aria-keyshortcuts="Control+K">
        <span aria-hidden="true">⌕</span>
        <span className="lbl">{t('cms.search')}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="cms-top-end">
        <a href={paths.home()} target="_blank" rel="noopener" className="cms-tosite">
          <span className="lbl">{t('cms.toSite')}</span> <span aria-hidden="true">↗</span>
          <span className="sr-only"> {t('cms.newTab')}</span>
        </a>
        {features.languages.length > 1 && (
          <label className="cms-lang">
            <span className="sr-only">{t('cms.lang')}</span>
            <select value={lang} onChange={(e) => { setLang(e.target.value as typeof lang); }}>
              {features.languages.map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        )}
        {features.languages.length === 1 && (
          <span className="cms-lang-one" title={t('cms.lang')}>
            {lang.toUpperCase()}
          </span>
        )}
        <details className="cms-me">
          <summary aria-label={t('cms.userMenu')}>
            <span className="cms-avatar" aria-hidden="true">
              {user.email.slice(0, 1).toUpperCase()}
            </span>
          </summary>
          <div className="cms-me-pop">
            <b>{user.email}</b>
            <span>{t(`cms.role.${user.role}`)}</span>
            <button type="button" className="btn light sm" onClick={onLogout}>
              {t('cms.logout')}
            </button>
          </div>
        </details>
      </div>
    </header>
  );
}
