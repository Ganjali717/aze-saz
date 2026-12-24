import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { Icon } from '../ui/Icon';
import { House, Menu, Music, Search, User } from '../ui/icons';

/** The bar at the bottom of a phone (mockups M01–M03). */
export function TabBar({ active, onSearch, onMenu, menuOpen }: { active: string | null; onSearch: () => void; onMenu: () => void; menuOpen: boolean }) {
  const { t } = useI18n();
  const here = (id: string) => (active === id ? 'page' : undefined);
  return (
    <nav className="tabbar" aria-label={t('header.tabbar')}>
      <Link to={paths.home()} aria-current={here('home')}>
        <Icon of={House} size={24} />
        {t('header.home')}
      </Link>
      <Link to={paths.ashiqs()} aria-current={here('ashiqs')}>
        <Icon of={User} size={24} />
        {t('nav.ashiqs')}
      </Link>
      <Link to={paths.havas()} aria-current={here('havas')}>
        <Icon of={Music} size={24} />
        {t('nav.havas')}
      </Link>
      <button type="button" aria-haspopup="dialog" onClick={onSearch}>
        <Icon of={Search} size={24} />
        {t('search.name')}
      </button>
      <button type="button" aria-expanded={menuOpen} aria-controls="mobile-nav" onClick={onMenu}>
        <Icon of={Menu} size={24} />
        {t('header.menu')}
      </button>
    </nav>
  );
}
