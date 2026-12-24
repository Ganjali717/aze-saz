import { useId, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { NavLink } from '../../features/nav/navModel';
import { useI18n } from '../../i18n/context';
import { NavLabel } from './NavLabel';

/** The entries of a section, those of one group under its word. */
export function SubLinks({ links, hint, onNavigate }: { links: NavLink[]; hint?: (l: NavLink) => string | undefined; onNavigate: () => void }) {
  const { t } = useI18n();
  const draw = (l: NavLink) => <SubLink key={l.to} link={l} hint={hint?.(l)} onNavigate={onNavigate} />;
  return links.map((l, i) => {
    if (!l.group) return draw(l);
    if (links[i - 1]?.group === l.group) return null;
    return (
      <div key={l.group} className="sub-group" role="group" aria-label={t(l.group)}>
        <p aria-hidden="true">{t(l.group)}</p>
        {links.filter((x) => x.group === l.group).map(draw)}
      </div>
    );
  });
}

// An entry of a section's menu, on the desktop with a line about it.
function SubLink({ link, hint, onNavigate }: { link: NavLink; hint?: string; onNavigate?: () => void }) {
  const id = useId();
  const words = hint ? (
    <>
      <b><NavLabel label={link.label} /></b>
      <small id={id} aria-hidden="true">{hint}</small>
    </>
  ) : (
    <NavLabel label={link.label} />
  );
  const about = hint ? id : undefined;
  if (link.to.startsWith('https://')) {
    return (
      <a className="sub-link" href={link.to} rel="noopener" target="_blank" aria-describedby={about} onClick={onNavigate}>
        {words}
      </a>
    );
  }
  return (
    <Link className="sub-link" to={link.to} aria-describedby={about} onClick={onNavigate}>
      {words}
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
