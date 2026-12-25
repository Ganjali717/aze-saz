import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { headerCategories } from './categories';
import { Icon } from '../../components/ui/Icon';
import { BookOpen, Mail, MapPin, Music, Search, Users, X } from '../../components/ui/icons';

// Search overlay of prototype v2 («Axtarış (Ctrl+K)»), the permanent search
// of TZ v2. Opened by the header button, Ctrl+K / ⌘K and «/»; Escape or a
// click outside closes it. Focus stays inside while it is open and returns to
// the opener on close (Header). Enter goes to /axtaris?q=&type=.
export function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const meta = useMeta();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);

  if (!open) return null;

  function submit(e: FormEvent) {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    onClose();
    setQ('');
    void navigate(paths.search({ q: query, type: type || undefined }));
  }

  // Escape closes; Tab cycles inside the dialog (focus trap).
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !boxRef.current) return;
    const items = [...boxRef.current.querySelectorAll<HTMLElement>('a[href], button, input, select')];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const quick = [
    { of: Users, label: t('footer.ashiqs'), to: paths.ashiqs() },
    { of: Music, label: t('nav.havas.catalog'), to: paths.havas() },
    { of: BookOpen, label: t('footer.library'), to: paths.library() },
    { of: MapPin, label: t('nav.goyce.xerite'), to: paths.goyceSection('xerite') },
    { of: Mail, label: t('top.submit'), to: paths.about('teqdim') },
  ];

  return createPortal(
    <div
      className="overlay sov open"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={boxRef} className="sbox" role="dialog" aria-modal="true" aria-label={t('search.label')} onKeyDown={onKeyDown}>
        <form className="sbox-in" role="search" onSubmit={submit}>
          <Icon of={Search} />
          <label className="sr-only" htmlFor="sq-type">
            {t('search.category')}
          </label>
          <select
            id="sq-type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
            }}
          >
            <option value="">{t('search.all')}</option>
            {headerCategories(meta.data).map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="sq">
            {t('search.label')}
          </label>
          <input
            ref={inputRef}
            id="sq"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder={t('search.placeholder')}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
            }}
          />
          <button type="button" className="kbd sbox-close" onClick={onClose} aria-label={t('search.close')} title={`${t('search.close')} (Esc)`}>
            <Icon of={X} />
          </button>
        </form>
        <div className="sres">
          <p className="grp">{t('search.quickLinks')}</p>
          {quick.map((x) => (
            <Link key={x.to} to={x.to} onClick={onClose}>
              <span className="r-ic" aria-hidden="true">
                <Icon of={x.of} />
              </span>
              {x.label}
            </Link>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
