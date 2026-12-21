import { Link } from 'react-router-dom';
import type { NavSection, NavSectionId } from '../../features/nav/navModel';
import { useI18n } from '../../i18n/context';
import { SubLink } from './SubLink';

// Desktop navigation (≥1240px), as in prototype v2: sections with ▾ open a
// mega menu on hover and on keyboard focus; «Haqqında» is a plain link
// (its pages are listed in the mobile menu and on the page itself).
export function MainNav({ nav, active }: { nav: NavSection[]; active: NavSectionId | null }) {
  const { t } = useI18n();
  return (
    <nav className="main-nav" aria-label={t('header.navLabel')}>
      <ul>
        {nav.map((s) => {
          const mega = s.id !== 'about' && s.links.length > 0;
          return (
          <li key={s.id} className={s.id === active ? 'nav-item on' : 'nav-item'}>
            <Link to={s.to} aria-current={s.id === active ? 'true' : undefined}>
              {t(s.label)}
              {mega && (
                <span className="chev" aria-hidden="true">
                  ▼
                </span>
              )}
            </Link>
            {mega && (
              <div className="mega">
                {s.links.map((l) => (
                  <SubLink key={l.to + String(l.disabled)} link={l} />
                ))}
              </div>
            )}
          </li>
          );
        })}
      </ul>
    </nav>
  );
}
