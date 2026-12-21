import { Link } from 'react-router-dom';
import type { NavLink } from '../../features/nav/navModel';
import { useI18n } from '../../i18n/context';
import { NavLabel } from './NavLabel';

// A mega-menu / mobile-menu entry. Disabled entries (the closed map) stay
// visible with a «Tezliklə» tag but are not links.
export function SubLink({ link, onNavigate }: { link: NavLink; onNavigate?: () => void }) {
  const { t } = useI18n();
  if (link.disabled) {
    return (
      <span className="sub-link is-disabled" aria-disabled="true">
        <NavLabel label={link.label} /> <span className="soon">{t('nav.soon')}</span>
      </span>
    );
  }
  return (
    <Link className="sub-link" to={link.to} onClick={onNavigate}>
      <NavLabel label={link.label} />
    </Link>
  );
}
