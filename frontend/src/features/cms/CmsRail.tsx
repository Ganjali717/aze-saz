import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import type { Principal } from './api';
import { CmsIcon } from './CmsIcon';
import { initials, personName } from './hello';
import type { NavEntry } from './sections';
import { Icon } from '../../components/ui/Icon';
import { ArrowUpRight } from '../../components/ui/icons';
import logoUrl from '../../assets/brand/logo-mark.svg';

const PHONE_ITEMS = 4; // the rest is behind «Menyu»

interface Props {
  user: Principal;
  nav: NavEntry[];
  current: NavEntry | undefined;
  inbox: number;
  phone: boolean;
  /** With words, not only icons. */
  open: boolean;
  onToggle: () => void;
  menuOpen: boolean;
  onMenu: (open: boolean) => void;
  onSearch: () => void;
  onLogout: () => void;
}

// The panel on the left: 232 px with words, 64 px with icons only (EM 24.12;
// the mockups had 96 px). On a phone it is a bar at the bottom, and all of it
// is a drawer behind «Menyu». There is no top bar: search, the link to the
// site and the user menu are at the panel's end.
export function CmsRail({ user, nav, current, inbox, phone, open, onToggle, menuOpen, onMenu, onSearch, onLogout }: Props) {
  const { t } = useI18n();
  const [tip, setTip] = useState<{ text: string; y: number } | null>(null);
  const folded = !phone && !open;
  // The name of an icon beside it, for the mouse and for the keyboard. It is
  // fixed to the window: the panel scrolls on a low screen and would cut it.
  const show = (e: SyntheticEvent) => {
    const at = (e.target as Element).closest<HTMLElement>('[data-tip]');
    const box = at?.getBoundingClientRect();
    setTip(folded && at && box ? { text: at.dataset.tip ?? '', y: box.top + box.height / 2 } : null);
  };
  const hide = () => { setTip(null); };

  const entry = (e: NavEntry) => {
    const n = e.icon === 'inbox' ? inbox : 0;
    return (
      <Link key={e.id} to={`${paths.cms()}/${e.id}`} className="cms-rail-item" data-tip={n > 0 ? `${t(e.label)} · ${String(n)}` : t(e.label)} aria-label={folded ? [t(e.label), n > 0 && `${String(n)} ${t('cms.rail.newInbox')}`].filter(Boolean).join(' ') : undefined} aria-current={e === current ? 'page' : undefined}>
        <CmsIcon name={e.icon} />
        <span className="cms-rail-word">{t(e.label)}</span>
        {n > 0 && (
          <b className="cms-badge">
            {n}
            <span className="sr-only"> {t('cms.rail.newInbox')}</span>
          </b>
        )}
      </Link>
    );
  };
  const groups = (
    <>
      {nav.filter((e) => !e.group).map(entry)}
      {(['content', 'site', 'office'] as const).map((g) => {
        const of = nav.filter((e) => e.group === g);
        return of.length > 0 && (
          <div key={g} className="cms-rail-group" role="group" aria-label={t(`cms.rail.group.${g}`)}>
            <p aria-hidden="true">{t(`cms.rail.group.${g}`)}</p>
            {of.map(entry)}
          </div>
        );
      })}
    </>
  );

  if (phone) {
    return (
      <>
        <nav className="cms-rail" aria-label={t('cms.navLabel')}>
          {nav.slice(0, PHONE_ITEMS).map(entry)}
          <button type="button" className="cms-rail-item" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => { onMenu(true); }}>
            <CmsIcon name="menu" />
            <span className="cms-rail-word">{t('cms.menu')}</span>
          </button>
        </nav>
        {menuOpen && (
          <Drawer onClose={() => { onMenu(false); }}>
            {groups}
            <button type="button" className="cms-rail-item" onClick={() => { onMenu(false); onSearch(); }}>
              <CmsIcon name="search" />
              <span className="cms-rail-word">{t('cms.rail.search')}</span>
            </button>
            <UserPanel user={user} onLogout={onLogout} />
          </Drawer>
        )}
      </>
    );
  }
  return (
    <nav id="cms-rail" className="cms-rail" aria-label={t('cms.navLabel')} onPointerOver={show} onPointerLeave={hide} onFocus={show} onBlur={hide} onScroll={hide} onKeyDown={(e) => { if (e.key === 'Escape') hide(); }}>
      <div className="cms-rail-top">
        <Link to={`${paths.cms()}/panel`} className="cms-mark cms-mark--logo" data-tip={t('cms.brand')} aria-label={t('cms.brand')}>
          <img src={logoUrl} alt="" width={40} height={40} />
        </Link>
        <b className="cms-rail-word" aria-hidden="true">{t('cms.brand')}</b>
        <button type="button" className="cms-rail-fold" data-tip={`${t('cms.rail.toggle')} (Ctrl \\)`} aria-label={t('cms.rail.toggle')} aria-expanded={open} aria-controls="cms-rail" aria-keyshortcuts="Control+\" onClick={() => { hide(); onToggle(); }}>
          <CmsIcon name="fold" />
        </button>
      </div>
      <div className="cms-rail-list">{groups}</div>
      <button type="button" className="cms-rail-item cms-rail-search" data-tip={`${t('cms.search')} (Ctrl K)`} aria-label={folded ? t('cms.rail.search') : undefined} aria-keyshortcuts="Control+K" onClick={onSearch}>
        <CmsIcon name="search" />
        <span className="cms-rail-word">{t('cms.rail.search')}</span>
        <kbd className="cms-rail-word">Ctrl K</kbd>
      </button>
      <UserMenu user={user} onLogout={onLogout} />
      {tip && <span className="cms-tip" style={{ top: tip.y }} aria-hidden="true">{tip.text}</span>}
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
      <summary data-tip={personName(user.email)}>
        <span className="cms-avatar">
          {initials(user.email)}
        </span>
        <span className="cms-rail-word">{personName(user.email)}</span>
        <span className="sr-only">{t('cms.userMenu')}</span>
      </summary>
      <div className="cms-me-pop">
        <UserPanel user={user} onLogout={onLogout} />
      </div>
    </details>
  );
}

function UserPanel({ user, onLogout }: { user: Principal; onLogout: () => void }) {
  const { t } = useI18n();
  return (
    <div className="cms-user">
      <b>{personName(user.email)}</b>
      <small>{user.email}</small>
      <small>{t(`cms.role.${user.role}`)}</small>
      <Link to={`${paths.cms()}/profil`}>{t('cms.me.title')}</Link>
      <a href={paths.home()} target="_blank" rel="noopener">
        {t('cms.toSite')}<Icon of={ArrowUpRight} size={16} side="after" />
        <span className="sr-only"> {t('cms.newTab')}</span>
      </a>
      <button type="button" className="cms-btn" onClick={onLogout}>
        {t('cms.logout')}
      </button>
    </div>
  );
}

/** The panel on a phone: slides in from the left. The dialog keeps the focus
 * inside and gives it back; Escape, a touch beside it, a swipe to the left and
 * the button close it. */
function Drawer({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const box = useRef<HTMLDialogElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const d = box.current;
    if (!d || d.open) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  }, []);
  const onEnd = (e: TouchEvent) => {
    const [a, b] = [from.current, e.changedTouches[0]];
    from.current = null;
    if (a && b && a.x - b.clientX > 60 && a.x - b.clientX > 2 * Math.abs(a.y - b.clientY)) onClose();
  };
  return (
    <dialog
      ref={box}
      className="cms-drawer"
      aria-label={t('cms.menu')}
      onClose={onClose}
      onClick={(e) => { if (e.target === box.current) onClose(); }}
      onTouchStart={(e) => { const p = e.touches[0]; from.current = p ? { x: p.clientX, y: p.clientY } : null; }}
      onTouchEnd={onEnd}
    >
      <div className="cms-drawer-in">
        <div className="cms-rail-top">
          <img className="cms-mark cms-mark--logo" src={logoUrl} alt="" width={40} height={40} aria-hidden="true" />
          <b aria-hidden="true">{t('cms.brand')}</b>
          <button type="button" className="cms-rail-fold" aria-label={t('cms.rail.close')} onClick={onClose}>
            <CmsIcon name="fold" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
