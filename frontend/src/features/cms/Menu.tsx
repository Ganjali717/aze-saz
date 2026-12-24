import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type ComponentProps } from 'react';
import { Icon } from '../../components/ui/Icon';
import { Check, ChevronDown } from '../../components/ui/icons';

const CloseMenu = createContext<() => void>(() => undefined);

// A button with a list under it (filters, bulk actions). Arrows, Home, End
// and Escape work as in a native menu; a choice closes it. `extra` is a text
// field under the list.
export function Menu({ label, active = false, primary = false, extra, children }: { label: ReactNode; active?: boolean; primary?: boolean; extra?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = () => [...(list.current?.querySelectorAll<HTMLElement>('[role^=menuitem], input:enabled') ?? [])];
  useLayoutEffect(() => {
    if (!open || !list.current || !button.current) return;
    // Opens to the left when the window ends on the right.
    setRight(button.current.getBoundingClientRect().left + list.current.offsetWidth > document.documentElement.clientWidth - 8);
    (list.current.querySelector<HTMLElement>('[aria-checked=true]') ?? items()[0])?.focus({ preventScroll: true });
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
        {label} <Icon of={ChevronDown} size={16} />
      </button>
      {open && (
        <div ref={list} className={right ? 'cms-menu-list right' : 'cms-menu-list'} onKeyDown={onKey}>
          <CloseMenu.Provider value={close}>
            <div role="menu">{children}</div>
            {extra}
          </CloseMenu.Provider>
        </div>
      )}
    </div>
  );
}

export interface Choice {
  value: string;
  label: string;
  icon?: ComponentProps<typeof Icon>['of'];
  /** Checked, in a list of several (`multiple`). */
  on?: boolean;
}

/** One choice of several (`value` is the current one, '' is «all»), several
 * at once (`multiple`), or plain commands (neither). */
export function Choices({ options, value, multiple = false, onChoose }: { options: readonly Choice[]; value?: string; multiple?: boolean; onChoose: (v: string) => void }) {
  const close = useContext(CloseMenu);
  return options.map((o) => (
    <button key={o.value} type="button" role={multiple ? 'menuitemcheckbox' : value === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={multiple ? o.on === true : value === undefined ? undefined : o.value === value} tabIndex={-1} onClick={() => { close(); onChoose(o.value); }}>
      {o.icon && <Icon of={o.icon} size={16} side="before" />}{o.label}
      {(multiple ? o.on : value !== undefined && o.value === value) && <Icon of={Check} size={16} side="after" />}
    </button>
  ));
}

/** A short text typed inside a menu; Enter takes it. */
export function MenuInput({ label, maxLength, disabled = false, onEnter }: { label: string; maxLength: number; disabled?: boolean; onEnter: (v: string) => void }) {
  const close = useContext(CloseMenu);
  return (
    <input
      type="text"
      aria-label={label}
      placeholder={label}
      maxLength={maxLength}
      disabled={disabled}
      onKeyDown={(e) => {
        const v = e.currentTarget.value.trim();
        if (e.key !== 'Enter' || !v) return;
        e.preventDefault();
        close();
        onEnter(v);
      }}
    />
  );
}
