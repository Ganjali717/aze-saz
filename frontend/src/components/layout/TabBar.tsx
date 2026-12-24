import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';

const icon = (d: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

/** The bar at the bottom of a phone (mockups M01–M03). */
export function TabBar({ active, onSearch, onMenu, menuOpen }: { active: string | null; onSearch: () => void; onMenu: () => void; menuOpen: boolean }) {
  const { t } = useI18n();
  const here = (id: string) => (active === id ? 'page' : undefined);
  return (
    <nav className="tabbar" aria-label={t('header.tabbar')}>
      <Link to={paths.home()} aria-current={here('home')}>
        {icon(<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />)}
        {t('header.home')}
      </Link>
      <Link to={paths.ashiqs()} aria-current={here('ashiqs')}>
        {icon(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>)}
        {t('nav.ashiqs')}
      </Link>
      <Link to={paths.havas()} aria-current={here('havas')}>
        {icon(<><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>)}
        {t('nav.havas')}
      </Link>
      <button type="button" aria-haspopup="dialog" onClick={onSearch}>
        {icon(<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>)}
        {t('search.name')}
      </button>
      <button type="button" aria-expanded={menuOpen} aria-controls="mobile-nav" onClick={onMenu}>
        {icon(<path d="M4 7h16M4 12h16M4 17h16" />)}
        {t('header.menu')}
      </button>
    </nav>
  );
}
