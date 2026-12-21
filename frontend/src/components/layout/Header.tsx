import { useCallback, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import { buildNav, sectionFor } from '../../features/nav/navModel';
import { HeaderSearch } from '../../features/search/HeaderSearch';
import { useI18n } from '../../i18n/context';
import { BrandLink } from './BrandLink';
import { MainNav } from './MainNav';
import { MobileNav } from './MobileNav';

export function Header() {
  const { t, lang } = useI18n();
  const meta = useMeta();
  const { pathname } = useLocation();
  const nav = useMemo(() => buildNav(meta.data, lang), [meta.data, lang]);
  const active = sectionFor(pathname, nav);

  // The menu remembers the page it was opened on, so navigating by any
  // means (links, back button) closes it without an effect.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const menuOpen = openedAt === pathname;
  const burgerRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => {
    setOpenedAt(null);
    burgerRef.current?.focus();
  }, []);

  return (
    <header className="site-header">
      <div className="wrap hdr">
        <BrandLink />
        <HeaderSearch />
        <button
          ref={burgerRef}
          type="button"
          className="icon-btn burger"
          aria-label={t('header.menuOpen')}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          onClick={() => {
            setOpenedAt(pathname);
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </div>
      <div className="nav-row">
        <div className="wrap">
          <MainNav nav={nav} active={active} />
        </div>
      </div>
      <MobileNav nav={nav} active={active} open={menuOpen} onClose={closeMenu} />
    </header>
  );
}
