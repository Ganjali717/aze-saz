import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { NavSection, NavSectionId } from '../../features/nav/navModel';
import { useI18n } from '../../i18n/context';
import { SubLink } from './SubLink';

const NO_HOVER = '(hover: none)';

// Desktop navigation (≥1240px), as in prototype v2: sections with ▼ open a
// mega menu on hover and on keyboard focus; «Haqqında» is a plain link.
// On touch screens (no hover, e.g. a tablet in landscape) the first tap on
// a section opens its menu and the second follows the link; a tap outside
// or Escape closes it (EM M2.9 rule 3).
export function MainNav({ nav, active }: { nav: NavSection[]; active: NavSectionId | null }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const [opened, setOpened] = useState<{ id: NavSectionId; at: string } | null>(null);
  const openId = opened?.at === pathname ? opened.id : null;
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!openId) return;
    const onDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setOpened(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpened(null);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openId]);

  return (
    <nav ref={navRef} className="main-nav" aria-label={t('header.navLabel')}>
      <ul>
        {nav.map((s) => {
          const mega = s.id !== 'about' && s.links.length > 0;
          const cls = ['nav-item', s.id === active && 'on', s.id === openId && 'open'].filter(Boolean).join(' ');
          return (
            <li key={s.id} className={cls}>
              <Link
                to={s.to}
                aria-current={s.id === active ? 'true' : undefined}
                aria-expanded={mega ? s.id === openId : undefined}
                onClick={(e) => {
                  if (!mega || s.id === openId || typeof window.matchMedia !== 'function' || !window.matchMedia(NO_HOVER).matches) return;
                  e.preventDefault();
                  setOpened({ id: s.id, at: pathname });
                }}
              >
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
