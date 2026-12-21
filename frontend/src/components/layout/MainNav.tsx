import { Link } from 'react-router-dom';
import type { NavSection, NavSectionId } from '../../features/nav/navModel';
import { useI18n } from '../../i18n/context';
import { SubLink } from './SubLink';

// Desktop navigation (≥1240px). Mega menus open on hover and on keyboard
// focus (CSS :focus-within), so every sub-item is reachable with Tab.
export function MainNav({ nav, active }: { nav: NavSection[]; active: NavSectionId | null }) {
  const { t } = useI18n();
  return (
    <nav className="main-nav" aria-label={t('header.navLabel')}>
      <ul>
        {nav.map((s) => (
          <li key={s.id} className={s.id === active ? 'nav-item on' : 'nav-item'}>
            <Link to={s.to} aria-current={s.id === active ? 'true' : undefined}>
              {t(s.label)}
              {s.links.length > 0 && (
                <span className="chev" aria-hidden="true">
                  ▾
                </span>
              )}
            </Link>
            {s.links.length > 0 && (
              <div className="mega">
                {s.links.map((l) => (
                  <SubLink key={l.to + String(l.disabled)} link={l} />
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
