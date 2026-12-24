import { useSite } from '../../api/site';
import { RadioButton } from '../../features/radio/RadioButton';
import { VisionButton } from '../../features/vision/VisionButton';
import { applyMenu } from '../../features/nav/applyMenu';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import { paths } from '../../app/paths';
import { buildNav, sectionFor } from '../../features/nav/navModel';
import { SearchOverlay } from '../../features/search/SearchOverlay';
import { useI18n } from '../../i18n/context';
import { BrandLink } from './BrandLink';
import { LangSwitch } from './LangSwitch';
import { MainNav } from './MainNav';
import { MobileNav } from './MobileNav';
import { StringsBand } from './StringsBand';
import { TabBar } from './TabBar';

// «/» opens the search unless the user is typing somewhere.
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

// The «Naxış» header of the mockups: brand · navigation · search, radio,
// vision mode, language; under it the strings of a saz. Dark on the
// home page. Below 1240px the navigation is in the menu; a phone has the bar
// at the bottom.
export function Header() {
  const { t, lang } = useI18n();
  const meta = useMeta();
  const { pathname } = useLocation();
  const menu = useSite()?.extra.menu;
  const nav = useMemo(() => applyMenu(buildNav(meta.data, lang), menu, lang), [meta.data, lang, menu]);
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

  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLButtonElement>(null);
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    searchRef.current?.focus();
  }, []);

  // Ctrl+K / ⌘K and «/» open the search overlay (prototype «Axtarış (Ctrl+K)»).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrlK = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target);
      if (!ctrlK && !slash) return;
      e.preventDefault();
      setOpenedAt(null);
      setSearchOpen(true);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <header className={pathname === paths.home() ? 'site-header site-header--night' : 'site-header'}>
      <div className="wrap hdr">
        <BrandLink />
        {/* «Haqqında» is in the footer and the phone menu, as in the mockups. */}
        <MainNav nav={nav.filter((s) => s.id !== 'about')} active={active} />
        <div className="hdr-actions">
          <button
            ref={searchRef}
            type="button"
            className="icon-btn hdr-search"
            title={t('search.title')}
            aria-label={t('search.title')}
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K /"
            onClick={() => {
              setSearchOpen(true);
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-4-4" />
            </svg>
          </button>
          <RadioButton />
          <VisionButton />
          <LangSwitch />
          <button
            ref={burgerRef}
            type="button"
            className="icon-btn burger"
            title={t('header.menu')}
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
      </div>
      <StringsBand />
      <MobileNav nav={nav} active={active} open={menuOpen} onClose={closeMenu} />
      <SearchOverlay open={searchOpen} onClose={closeSearch} />
      {createPortal(<TabBar active={pathname === paths.home() ? 'home' : active} menuOpen={menuOpen} onSearch={() => { setSearchOpen(true); }} onMenu={() => { setOpenedAt(pathname); }} />, document.body)}
    </header>
  );
}
