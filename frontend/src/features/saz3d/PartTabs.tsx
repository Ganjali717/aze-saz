import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../../i18n/context';

interface Part { key: string; name: string }

/** The parts of a thing as a tab list; the arrow keys move between them. */
export function PartTabs({ base, label, parts, selected, onSelect }: { base: string; label: string; parts: Part[]; selected: number; onSelect: (i: number) => void }) {
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (i: number) => {
    const n = (i + parts.length) % parts.length;
    onSelect(n);
    tabs.current[n]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowDown: selected + 1, ArrowRight: selected + 1, ArrowUp: selected - 1, ArrowLeft: selected - 1, Home: 0, End: parts.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(to);
  };
  return (
    <div className="parts" role="tablist" aria-orientation="vertical" aria-label={label} onKeyDown={onKey}>
      {parts.map((p, i) => (
        <button
          key={p.key}
          ref={(el) => { tabs.current[i] = el; }}
          id={`${base}-tab-${p.key}`}
          type="button"
          role="tab"
          aria-selected={i === selected}
          aria-controls={`${base}-panel`}
          tabIndex={i === selected ? 0 : -1}
          className={i === selected ? 'piece on' : 'piece'}
          onClick={() => { onSelect(i); }}
        >
          <i aria-hidden="true">{i + 1}</i>
          <b>{p.name}</b>
        </button>
      ))}
    </div>
  );
}

/** The picture with the numbers of the parts on it. */
export function PartPicture({ children, parts, marks, selected, onSelect }: { children: ReactNode; parts: Part[]; marks: Partial<Record<string, { x: number; y: number }>>; selected: number; onSelect: (i: number) => void }) {
  return (
    <div className="anat-in">
      {children}
      {parts.map((p, i) => {
        const at = marks[p.key];
        return at && (
          <button key={p.key} type="button" tabIndex={-1} aria-hidden="true" className={i === selected ? 'hs on' : 'hs'} style={{ left: `${String(at.x)}%`, top: `${String(at.y)}%` }} onClick={() => { onSelect(i); }}>
            {i + 1}
          </button>
        );
      })}
    </div>
  );
}

/** «3D-də bax» / «2D-yə qayıt» and what to do with the model. */
export function ModelSwitch({ open, state, onOpen, onBack }: { open: boolean; state: 'picture' | 'loading' | 'failed'; onOpen: () => void; onBack: () => void }) {
  const { t } = useI18n();
  return (
    <div className="anat-switch">
      <button type="button" className="btn light sm" disabled={state === 'loading'} onClick={open ? onBack : onOpen}>
        {t(state === 'loading' ? 'page.loading' : open ? 'home.saz.2d' : 'home.saz.3d')}
      </button>
      <p role="status">{state === 'failed' ? t('home.saz.3d.failed') : open ? t('home.saz.3d.hint') : ''}</p>
    </div>
  );
}
