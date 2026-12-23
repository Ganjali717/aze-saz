import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type ItemSummary } from './api';
import { useLabel } from './msg';
import { flat, type NavEntry } from './sections';

interface Hit {
  key: string;
  to: string;
  label: string;
  hint: string;
}

// Ctrl+K: one box for the CMS sections and the materials (title search).
export function CmsSearch({ nav, onClose }: { nav: readonly NavEntry[]; onClose: () => void }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const navigate = useNavigate();
  const box = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [deb, setDeb] = useState('');
  const [active, setActive] = useState(0);
  useEffect(() => {
    const d = box.current;
    if (!d || d.open) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => { setDeb(q.trim()); }, 200);
    return () => { window.clearTimeout(id); };
  }, [q]);
  const items = useQuery({
    queryKey: cmsKeys.items({ q: deb, limit: '8' }),
    queryFn: () => cms<{ items: ItemSummary[] }>('GET', `/cms/items?limit=8&q=${encodeURIComponent(deb)}`),
    enabled: deb.length >= 2,
  });
  const needle = q.trim().toLocaleLowerCase('az');
  const sections: Hit[] = flat(nav).filter(({ label }) => t(label).toLocaleLowerCase('az').includes(needle)).map(({ id, label }) => ({
    key: `s:${id}`,
    to: `${paths.cms()}/${id}`,
    label: t(label),
    hint: t('cms.search.sections'),
  }));
  const found: Hit[] = (deb.length >= 2 ? items.data?.items ?? [] : []).map((it) => ({
    key: `i:${it.kind}:${it.id}`,
    to: `${paths.cms()}/material/${it.kind}/${encodeURIComponent(it.id)}`,
    label: it.title || it.id,
    hint: lbl(`cms.kind.${it.kind}`, it.kind),
  }));
  const hits = [...sections, ...found];
  const go = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    void navigate(h.to);
  };
  return (
    <dialog ref={box} className="cms-search" aria-label={t('cms.search')} onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <input
        type="search"
        autoFocus
        value={q}
        maxLength={200}
        placeholder={t('cms.search.placeholder')}
        aria-label={t('cms.search')}
        aria-controls="cms-search-hits"
        aria-activedescendant={hits[active] ? `cms-hit-${active}` : undefined}
        onChange={(e) => { setQ(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(active + 1, hits.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
          if (e.key === 'Enter') { e.preventDefault(); go(hits[active]); }
        }}
      />
      <ul id="cms-search-hits" role="listbox" aria-label={t('cms.search')}>
        {hits.map((h, i) => (
          <li key={h.key} id={`cms-hit-${i}`} role="option" aria-selected={i === active} className={i === active ? 'on' : undefined} onMouseEnter={() => { setActive(i); }} onClick={() => { go(h); }}>
            <span>{h.label}</span>
            <small>{h.hint}</small>
          </li>
        ))}
        {hits.length === 0 && <li className="muted">{t('cms.search.empty')}</li>}
      </ul>
    </dialog>
  );
}
