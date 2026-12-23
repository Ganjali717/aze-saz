import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const CloseMenu = createContext<() => void>(() => undefined);

// A button with a list under it (filters, bulk actions). Arrows, Home, End
// and Escape work as in a native menu; a choice closes it.
export function Menu({ label, active = false, primary = false, children }: { label: ReactNode; active?: boolean; primary?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = () => [...(list.current?.querySelectorAll<HTMLElement>('[role^=menuitem], input') ?? [])];
  useLayoutEffect(() => {
    if (!open || !list.current || !button.current) return;
    // Opens to the left when the window ends on the right.
    setRight(button.current.getBoundingClientRect().left + list.current.offsetWidth > document.documentElement.clientWidth - 8);
    (list.current.querySelector<HTMLElement>('input, [aria-checked=true]') ?? items()[0])?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', out);
    return () => { document.removeEventListener('pointerdown', out); };
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined || ((e.key === 'Home' || e.key === 'End') && e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  };
  return (
    <div
      className="cms-menu"
      ref={box}
      onBlur={(e) => {
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={button} type="button" className={`cms-btn${primary ? ' primary' : ''}${active ? ' on' : ''}`} aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(!open); }}>
        {label} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div ref={list} role="menu" className={right ? 'cms-menu-list right' : 'cms-menu-list'} onKeyDown={onKey}>
          <CloseMenu.Provider value={close}>{children}</CloseMenu.Provider>
        </div>
      )}
    </div>
  );
}

export interface Choice {
  value: string;
  label: string;
}

/** One choice of several; `value` '' is «all». */
export function Choices({ options, value, onChoose }: { options: readonly Choice[]; value: string; onChoose: (v: string) => void }) {
  const close = useContext(CloseMenu);
  return options.map((o) => (
    <button key={o.value} type="button" role="menuitemradio" aria-checked={o.value === value} tabIndex={-1} onClick={() => { close(); onChoose(o.value); }}>
      {o.label}
    </button>
  ));
}
