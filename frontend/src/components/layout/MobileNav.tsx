import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { NavSection } from '../../features/nav/navModel';
import { HeaderSearch } from '../../features/search/HeaderSearch';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { NavTo, SubLink } from './SubLink';
import { Icon } from '../ui/Icon';
import { ArrowRight, X } from '../ui/icons';

// Full-screen menu below 1240px. Escape closes it; focus moves to the close
// button on open and back to the burger on close (handled by Header).
// Rendered into <body>: the sticky header's backdrop-filter would otherwise
// become the containing block of this position:fixed panel.
export function MobileNav({
  nav,
  active,
  open,
  onClose,
}: {
  nav: NavSection[];
  active: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);

  return createPortal(
    <div
      id="mobile-nav"
      className={open ? 'mnav open' : 'mnav'}
      role="dialog"
      aria-modal="true"
      aria-label={t('header.menu')}
      hidden={!open}
    >
      <div className="mnav-head">
        <b>{t('header.menu')}</b>
        <button ref={closeRef} type="button" className="icon-btn" aria-label={t('header.menuClose')} onClick={onClose}>
          <Icon of={X} />
        </button>
      </div>
      <HeaderSearch idPrefix="ms" onSubmitted={onClose} />
      <Link className="mnav-row" to={paths.home()} onClick={onClose}>
        {t('header.home')}
      </Link>
      {nav.map((s) => (
        <details key={s.id} open={s.id === active}>
          <summary aria-current={s.id === active ? 'true' : undefined}>{s.text ?? t(s.label)}</summary>
          <NavTo className="sub-link sub-link--all" to={s.to} onClick={onClose}>
            {s.text ?? t(s.label)}<Icon of={ArrowRight} size={16} side="after" />
          </NavTo>
          {s.links.map((l) => (
            <SubLink key={l.to} link={l} onNavigate={onClose} />
          ))}
        </details>
      ))}
      <div className="mnav-utility">
        <Link to={paths.about('teqdim')} onClick={onClose}>
          {t('top.submit')}
        </Link>
        <Link to={paths.about('elaqe')} onClick={onClose}>
          {t('top.contact')}
        </Link>
        <Link to={paths.vision()} onClick={onClose}>
          {t('vis.title')}
        </Link>
        <Link to={paths.cmsLogin()} onClick={onClose}>
          {t('top.cms')}
        </Link>
      </div>
    </div>,
    document.body,
  );
}
