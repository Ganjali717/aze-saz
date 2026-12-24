import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n/context';
import { errorText } from './errors';
import { ToastContext, type ToastInput } from './toastContext';
import { Icon } from '../../components/ui/Icon';
import { Check, TriangleAlert, X } from '../../components/ui/icons';

interface Toast extends ToastInput {
  id: number;
}

const SHOWN_MS = 6_000;
const UNDO_MS = 12_000;
const MAX = 3;

// Messages of mockup V2Lovhe («✓ … mərhələsinə keçdi — Geri al»). The list
// is a live region that is always there, so screen readers announce it.
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const add = useCallback((x: ToastInput) => {
    next.current += 1;
    const id = next.current;
    setToasts((list) => [...list, { ...x, id }].slice(-MAX));
  }, []);
  const close = useCallback((id: number) => {
    setToasts((list) => list.filter((x) => x.id !== id));
  }, []);
  const undo = async (x: Toast) => {
    close(x.id);
    if (!x.undo) return;
    try {
      add({ text: await x.undo() });
    } catch (e) {
      add({ text: errorText(e, t), error: true });
    }
  };
  return (
    <ToastContext.Provider value={add}>
      {children}
      <div className="cms-toasts" role="status" aria-label={t('cms.toast.region')}>
        {toasts.map((x) => (
          <ToastCard key={x.id} toast={x} onClose={close} onUndo={() => void undo(x)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({ toast, onClose, onUndo }: { toast: Toast; onClose: (id: number) => void; onUndo: () => void }) {
  const { t } = useI18n();
  // The clock stops while the pointer or the focus is on the message.
  const [held, setHeld] = useState(false);
  const { id, undo, error } = toast;
  useEffect(() => {
    if (held || error) return;
    const timer = window.setTimeout(() => { onClose(id); }, undo ? UNDO_MS : SHOWN_MS);
    return () => { window.clearTimeout(timer); };
  }, [held, error, id, undo, onClose]);
  return (
    <div
      className={error ? 'cms-toast bad' : 'cms-toast'}
      onMouseEnter={() => { setHeld(true); }}
      onMouseLeave={() => { setHeld(false); }}
      onFocus={() => { setHeld(true); }}
      onBlur={() => { setHeld(false); }}
    >
      <Icon of={error ? TriangleAlert : Check} />
      <p>{toast.text}</p>
      {undo && (
        <button type="button" className="cms-toast-undo" onClick={onUndo}>
          {t('cms.toast.undo')}
        </button>
      )}
      <button type="button" className="cms-toast-x" aria-label={t('cms.toast.close')} onClick={() => { onClose(id); }}>
        <Icon of={X} />
      </button>
    </div>
  );
}
