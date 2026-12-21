import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface TabDef {
  id: string;
  label: string;
  count?: number;
}

// WAI-ARIA tabs with automatic activation: arrows, Home and End move and
// select. The selected tab lives in the URL (owner passes `selected`).
export function Tabs({ tabs, selected, onSelect, label, children }: { tabs: TabDef[]; selected: string; onSelect: (id: string) => void; label: string; children: ReactNode }) {
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(0, tabs.findIndex((t) => t.id === selected));

  const move = (i: number) => {
    const n = (i + tabs.length) % tabs.length;
    const tab = tabs[n];
    if (!tab) return;
    onSelect(tab.id);
    refs.current[n]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const map: Record<string, number> = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 };
    const to = map[e.key];
    if (to !== undefined) {
      e.preventDefault();
      move(to);
    }
  };
  const current = tabs[index];

  return (
    <div className="tabs-wrap">
      <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${base}-${t.id}`}
            type="button"
            role="tab"
            aria-selected={i === index}
            aria-controls={`${base}-panel`}
            tabIndex={i === index ? 0 : -1}
            className={i === index ? 'tab on' : 'tab'}
            onClick={() => {
              onSelect(t.id);
            }}
          >
            {t.label}
            {t.count !== undefined && <span className="tab-count">{t.count}</span>}
          </button>
        ))}
      </div>
      <div className="tab-panel" id={`${base}-panel`} role="tabpanel" aria-labelledby={current ? `${base}-${current.id}` : undefined} tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
