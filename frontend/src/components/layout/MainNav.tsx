import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { queries } from '../../api/queries';
import type { NavLink, NavSection } from '../../features/nav/navModel';
import { useI18n } from '../../i18n/context';
import { NavTo, SubLink } from './SubLink';

const CLOSE_MS = 150; // the way from the section to its menu crosses the strings

// Desktop navigation (≥1240px, EM 24.12): a section is a link with a menu
// under the strings. Mouse: hover opens. Keyboard: Enter, Space or ArrowDown
// opens, arrows move, Escape closes; Enter again follows the link. Touch: the
// first tap opens, the second follows.
export function MainNav({ nav, active }: { nav: NavSection[]; active: string | null }) {
  const { t, tn } = useI18n();
  const { pathname } = useLocation();
  const base = useId();
  const [opened, setOpened] = useState<{ id: string; at: string } | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  const openId = opened?.at === pathname ? opened.id : null;
  const navRef = useRef<HTMLElement>(null);
  const timer = useRef(0);
  const touch = useRef(false);
  // The numbers in the hints: asked for when a menu is first opened.
  const counts = useQuery({ ...queries.home(), enabled: wasOpen }).data?.counts;

  const open = (id: string) => {
    window.clearTimeout(timer.current);
    setWasOpen(true);
    setOpened({ id, at: pathname });
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setOpened(null);
  };

  useEffect(() => () => { window.clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (!openId) return;
    const onDown = (e: globalThis.PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setOpened(null);
    };
    // Opened by the mouse, it closes from anywhere.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpened(null);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openId]);

  const links = (item: Element) => [...item.querySelectorAll<HTMLElement>('.mega a')];
  const onKeyDown = (e: KeyboardEvent<HTMLLIElement>, s: NavSection) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const item = e.currentTarget;
    const top = item.querySelector<HTMLElement>(':scope > a');
    const onTop = e.target === top;
    const list = links(item);
    const at = list.indexOf(e.target as HTMLElement);
    const isOpen = s.id === openId;
    const go = (el: HTMLElement | null | undefined) => {
      e.preventDefault();
      el?.focus();
    };
    switch (e.key) {
      case 'Escape':
        if (isOpen) {
          close();
          go(top);
        }
        return;
      case 'Enter':
        if (onTop && !isOpen) {
          e.preventDefault();
          open(s.id);
        }
        return;
      case ' ':
        if (onTop) {
          e.preventDefault();
          if (isOpen) close();
          else open(s.id);
        }
        return;
      case 'ArrowDown':
        if (!isOpen) open(s.id);
        // The menu is visible after the next frame; only then it takes focus.
        if (onTop) {
          e.preventDefault();
          requestAnimationFrame(() => { requestAnimationFrame(() => list[0]?.focus()); });
        } else go(list[(at + 1) % list.length]);
        return;
      case 'ArrowUp':
        if (at >= 0) go(at === 0 ? top : list[at - 1]);
        return;
      case 'Home':
      case 'End':
        if (at >= 0) go(e.key === 'Home' ? list[0] : list[list.length - 1]);
        return;
      case 'ArrowRight':
      case 'ArrowLeft': {
        const tops = [...(navRef.current?.querySelectorAll<HTMLElement>('.nav-item > a') ?? [])];
        const i = top ? tops.indexOf(top) : -1;
        close();
        go(tops[(i + (e.key === 'ArrowRight' ? 1 : -1) + tops.length) % tops.length]);
        return;
      }
    }
  };

  const hint = (l: NavLink) => {
    if (!l.hint) return undefined;
    const n = l.hint.count ? counts?.[l.hint.count[0]] : undefined;
    return n && l.hint.count ? `${tn(n, l.hint.count[1])}, ${t(l.hint.key)}` : t(l.hint.key);
  };

  return (
    <nav ref={navRef} className="main-nav" aria-label={t('header.navLabel')}>
      <ul>
        {nav.map((s) => {
          const mega = s.links.length > 0;
          const isOpen = s.id === openId;
          const cls = ['nav-item', s.id === active && 'on', isOpen && 'open'].filter(Boolean).join(' ');
          return (
            <li
              key={s.id}
              className={cls}
              onPointerEnter={(e: PointerEvent) => { if (mega && e.pointerType === 'mouse') open(s.id); }}
              onPointerLeave={(e: PointerEvent) => {
                if (e.pointerType !== 'mouse') return;
                window.clearTimeout(timer.current);
                timer.current = window.setTimeout(() => { setOpened((o) => (o?.id === s.id ? null : o)); }, CLOSE_MS);
              }}
              onKeyDown={mega ? (e) => { onKeyDown(e, s); } : undefined}
              onBlur={(e) => {
                // Tab out of the menu closes it; a click elsewhere is above.
                if (isOpen && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
              }}
            >
              <NavTo
                to={s.to}
                aria-current={s.id === active ? 'true' : undefined}
                aria-haspopup={mega ? 'true' : undefined}
                aria-expanded={mega ? isOpen : undefined}
                aria-controls={mega ? `${base}-${s.id}` : undefined}
                onPointerDown={(e) => { touch.current = e.pointerType === 'touch'; }}
                onClick={(e) => {
                  if (mega && !isOpen && touch.current) {
                    e.preventDefault();
                    open(s.id);
                  } else close();
                  touch.current = false;
                }}
              >
                {s.text ?? t(s.label)}
              </NavTo>
              {mega && (
                <div className="mega" id={`${base}-${s.id}`}>
                  {s.links.map((l) => (
                    <SubLink key={l.to} link={l} hint={hint(l)} onNavigate={close} />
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
