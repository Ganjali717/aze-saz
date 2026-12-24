import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { NavLink } from '../../features/nav/navModel';
import { NavLabel } from './NavLabel';

// A mega-menu / mobile-menu entry.
export function SubLink({ link, onNavigate }: { link: NavLink; onNavigate?: () => void }) {
  if (link.to.startsWith('https://')) {
    return (
      <a className="sub-link" href={link.to} rel="noopener" target="_blank" onClick={onNavigate}>
        <NavLabel label={link.label} />
      </a>
    );
  }
  return (
    <Link className="sub-link" to={link.to} onClick={onNavigate}>
      <NavLabel label={link.label} />
    </Link>
  );
}

// NavTo is a router link for site paths and a new-tab link for https://
// addresses editors put in the menu (CMS «Menyu»).
export function NavTo({ to, children, ...rest }: { to: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  if (to.startsWith('https://')) {
    return (
      <a href={to} rel="noopener" target="_blank" {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link to={to} {...rest}>
      {children}
    </Link>
  );
}
