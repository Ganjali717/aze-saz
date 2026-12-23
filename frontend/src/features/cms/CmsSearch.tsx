import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { azFold, highlight } from '../../lib/azNormalize';
import { cms, cmsKeys, type ItemSummary, type Role } from './api';
import { commandsFor, matches } from './commands';
import { errorText } from './errors';
import { useLabel } from './msg';
import { flat, type NavEntry } from './sections';

interface Hit {
  key: string;
  to: string;
  label: string;
  hint?: string;
}

// The command palette (Ctrl K): sections, actions and materials in one box.
// Materials come from the server, which folds Azerbaijani letters and puts
// the exact name first.
export function CmsSearch({ nav, role, onClose }: { nav: readonly NavEntry[]; role: Role; onClose: () => void }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const navigate = useNavigate();
  const box = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [deb, setDeb] = useState('');
  const [active, setActive] = useState(0);
  // Enter pressed before the materials arrived: open the first one then.
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const d = box.current;
    if (!d || d.open) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  }, []);
  const text = q.trim();
  useEffect(() => {
    const id = window.setTimeout(() => { setDeb(text); }, 150);
    return () => { window.clearTimeout(id); };
  }, [text]);
  const long = azFold(text).length >= 2;
  const items = useQuery({
    queryKey: cmsKeys.search(deb),
    queryFn: () => cms<{ items: ItemSummary[] }>('GET', `/cms/search?limit=8&q=${encodeURIComponent(deb)}`),
    enabled: long && deb.length >= 2,
  });
  const waiting = long && (deb !== text || items.isPending);
  const groups: { id: string; label: string; hits: Hit[] }[] = [
    {
      id: 'actions',
      label: t('cms.search.actions'),
      hits: commandsFor(role, t)
        .filter((c) => text !== '' && matches(`${c.label} ${c.words}`, text))
        .map((c) => ({ key: `a:${c.id}`, to: `${paths.cms()}/${c.to}`, label: c.label })),
    },
    {
      id: 'sections',
      label: t('cms.search.sections'),
      hits: flat(nav)
        .filter(({ label }) => matches(t(label), text))
        .map(({ id, label }) => ({ key: `s:${id}`, to: `${paths.cms()}/${id}`, label: t(label) })),
    },
    {
      id: 'items',
      label: t('cms.search.items'),
      hits: (long && !waiting ? (items.data?.items ?? []) : []).map((it) => ({
        key: `i:${it.kind}:${it.id}`,
        to: `${paths.cms()}/material/${it.kind}/${encodeURIComponent(it.id)}`,
        label: it.title || it.id,
        hint: `${lbl(`cms.kind.${it.kind}`, it.kind)} · ${lbl(`cms.wf.${it.workflow}`, it.workflow)}`,
      })),
    },
  ].filter((g) => g.hits.length > 0);
  const hits = groups.flatMap((g) => g.hits);
  const go = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    void navigate(h.to);
  };
  const first = hits[0]?.to;
  useEffect(() => {
    if (!entered || waiting || !first) return;
    onClose();
    void navigate(first);
  }, [entered, waiting, first, onClose, navigate]);
  useEffect(() => {
    box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <dialog ref={box} className="cms-search" aria-label={t('cms.search')} onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <input
        type="search"
        role="combobox"
        aria-expanded="true"
        aria-autocomplete="list"
        autoFocus
        value={q}
        maxLength={100}
        placeholder={t('cms.search.placeholder')}
        aria-label={t('cms.search')}
        aria-controls="cms-search-hits"
        aria-activedescendant={hits[active] ? `cms-hit-${active}` : undefined}
        onChange={(e) => { setQ(e.target.value); setActive(0); setEntered(false); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(active + 1, Math.max(hits.length - 1, 0))); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
          if (e.key === 'Enter') {
            e.preventDefault();
            if (hits[active]) go(hits[active]);
            else setEntered(true);
          }
        }}
      />
      <div id="cms-search-hits" className="cms-hits" role="listbox" aria-label={t('cms.search')}>
        {groups.map((g) => (
          <div key={g.id} role="group" aria-labelledby={`cms-hits-${g.id}`}>
            <h2 id={`cms-hits-${g.id}`} role="presentation">{g.label}</h2>
            {g.hits.map((h) => {
              const i = hits.indexOf(h);
              return (
                <div key={h.key} id={`cms-hit-${i}`} role="option" aria-selected={i === active} className={i === active ? 'on' : undefined} onMouseMove={() => { setActive(i); }} onClick={() => { go(h); }}>
                  <span>
                    {highlight(h.label, text).map((p, j) => (p.match ? <mark key={j}>{p.text}</mark> : p.text))}
                  </span>
                  {h.hint && <small>{h.hint}</small>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="cms-hits-note" role="status">
        {waiting && t('cms.search.loading')}
        {!waiting && items.isError && long && errorText(items.error, t)}
        {!waiting && !items.isError && hits.length === 0 && t('cms.search.none')}
      </p>
    </dialog>
  );
}
