import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { features } from '../../config/features';
import { useI18n } from '../../i18n/context';
import type { Principal } from './api';
import { CmsIcon } from './CmsIcon';
import { initials, personName } from './hello';
import type { NavEntry } from './sections';

const PHONE_ITEMS = 4; // the rest is behind «Menyu»

interface Props {
  user: Principal;
  nav: NavEntry[];
  current: NavEntry | undefined;
  inbox: number;
  phone: boolean;
  menuOpen: boolean;
  onMenu: (open: boolean) => void;
  onSearch: () => void;
  onLogout: () => void;
}

// The navigation rail of the mockups: 96 px on the left, a bottom bar on a
// phone. There is no top bar: search, the link to the site and the user
// menu are at the rail's end.
export function CmsRail({ user, nav, current, inbox, phone, menuOpen, onMenu, onSearch, onLogout }: Props) {
  const { t } = useI18n();
  const entry = (e: NavEntry) => (
    <Link key={e.id} to={`${paths.cms()}/${e.id}`} className="cms-rail-item" aria-current={e === current ? 'page' : undefined}>
      <CmsIcon name={e.icon} />
      <span>{t(e.label)}</span>
      {e.icon === 'inbox' && inbox > 0 && (
        <b className="cms-badge">
          {inbox}
          <span className="sr-only"> {t('cms.rail.newInbox')}</span>
        </b>
      )}
    </Link>
  );
  if (phone) {
    return (
      <>
        <nav className="cms-rail" aria-label={t('cms.navLabel')}>
          {nav.slice(0, PHONE_ITEMS).map(entry)}
          <button type="button" className="cms-rail-item" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => { onMenu(true); }}>
            <CmsIcon name="menu" />
            <span>{t('cms.menu')}</span>
          </button>
        </nav>
        {menuOpen && (
          <PhoneMenu onClose={() => { onMenu(false); }}>
            {nav.slice(PHONE_ITEMS).map(entry)}
            <button type="button" className="cms-rail-item" onClick={() => { onMenu(false); onSearch(); }}>
              <CmsIcon name="search" />
              <span>{t('cms.rail.search')}</span>
            </button>
            <UserPanel user={user} onLogout={onLogout} />
          </PhoneMenu>
        )}
      </>
    );
  }
  return (
    <nav className="cms-rail" aria-label={t('cms.navLabel')}>
      <Link to={`${paths.cms()}/panel`} className="cms-mark" aria-label={t('cms.brand')}>
        G
      </Link>
      {nav.map(entry)}
      <button type="button" className="cms-rail-item cms-rail-search" aria-keyshortcuts="Control+K" title={`${t('cms.search')} (Ctrl K)`} onClick={onSearch}>
        <CmsIcon name="search" />
        <span>{t('cms.rail.search')}</span>
      </button>
      <UserMenu user={user} onLogout={onLogout} />
    </nav>
  );
}

function UserMenu({ user, onLogout }: { user: Principal; onLogout: () => void }) {
  const { t } = useI18n();
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // Closes on Escape and on a click elsewhere.
    const close = (e: Event) => {
      const d = box.current;
      if (!d?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return;
        d.querySelector('summary')?.focus();
      } else if (d.contains(e.target as Node)) return;
      d.open = false;
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, []);
  return (
    <details ref={box} className="cms-me">
      <summary aria-label={`${initials(user.email)} · ${t('cms.userMenu')}`}>
        <span className="cms-avatar" aria-hidden="true">
          {initials(user.email)}
        </span>
      </summary>
      <div className="cms-me-pop">
        <UserPanel user={user} onLogout={onLogout} />
      </div>
    </details>
  );
}

function UserPanel({ user, onLogout }: { user: Principal; onLogout: () => void }) {
  const { t, lang, setLang } = useI18n();
  return (
    <div className="cms-user">
      <b>{personName(user.email)}</b>
      <small>{user.email}</small>
      <small>{t(`cms.role.${user.role}`)}</small>
      {features.languages.length > 1 && (
        <label>
          {t('cms.lang')}
          <select className="sel" value={lang} onChange={(e) => { setLang(e.target.value as typeof lang); }}>
            {features.languages.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
      )}
      <Link to={`${paths.cms()}/profil`}>{t('cms.me.title')}</Link>
      <a href={paths.home()} target="_blank" rel="noopener">
        {t('cms.toSite')} <span aria-hidden="true">↗</span>
        <span className="sr-only"> {t('cms.newTab')}</span>
      </a>
      <button type="button" className="cms-btn" onClick={onLogout}>
        {t('cms.logout')}
      </button>
    </div>
  );
}

function PhoneMenu({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const { t } = useI18n();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = box.current;
    if (!d || d.open) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  }, []);
  return (
    <dialog ref={box} className="cms-sheet" aria-label={t('cms.menu')} onClose={onClose} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      {children}
    </dialog>
  );
}
