import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/context';
import { PLAIN, setVision } from './vision';
import { VisionForm } from './VisionForm';

/** The half-filled circle of the header and the panel under it. Alt+A opens
 * and closes it anywhere. The page stays in view: every choice shows at once. */
export function VisionButton() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyA') {
        e.preventDefault();
        setOpen((x) => !x);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, []);
  useEffect(() => {
    if (!open) return;
    const back = button.current;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !panel.current?.contains(e.target) && !back?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      back?.focus();
    };
  }, [open]);
  return (
    <div className="vis">
      <button ref={button} type="button" className="icon-btn" title={`${t('vis.title')} (Alt+A)`} aria-label={t('vis.button')} aria-expanded={open} aria-haspopup="dialog" aria-keyshortcuts="Alt+A" onClick={() => { setOpen(!open); }}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div ref={panel} className="vis-panel" role="dialog" aria-labelledby="vis-t" tabIndex={-1}>
          <div className="vis-head">
            <div>
              <h2 id="vis-t">{t('vis.title')}</h2>
              <p>{t('vis.kept')}</p>
            </div>
            <button type="button" className="icon-btn" aria-label={t('vis.close')} onClick={() => { setOpen(false); }}>
              ✕
            </button>
          </div>
          <VisionForm />
          <div className="vis-foot">
            <button type="button" className="btn light" onClick={() => { setVision(PLAIN); }}>
              {t('vis.reset')}
            </button>
            <button type="button" className="btn dark" onClick={() => { setOpen(false); }}>
              {t('vis.done')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
