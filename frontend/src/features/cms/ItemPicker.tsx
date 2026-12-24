import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useMeta } from '../../api/meta';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type ItemSummary } from './api';

// Finds one material by name and hands it over: nobody types ids. Arrow
// keys move, Enter takes.
export function ItemPicker({ kind, label, only, onPick }: { kind: string; label: string; only?: (x: ItemSummary) => boolean; onPick: (x: ItemSummary) => void }) {
  const { t } = useI18n();
  const meta = useMeta();
  const mediaKind = (k: string) => meta.data?.mediaKinds.find((x) => x.value === k)?.label ?? k;
  const id = useId();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const res = useQuery({
    queryKey: cmsKeys.items({ kind, q, pick: '1' }),
    queryFn: () => cms<{ items: ItemSummary[] }>('GET', `/cms/items?kind=${kind}&pageSize=50${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`),
    placeholderData: keepPreviousData,
  });
  const items = (res.data?.items ?? []).filter((x) => !only || only(x)).slice(0, 12);
  const active = Math.min(at, items.length - 1);
  return (
    <div className="cms-pick">
      <label>
        {label}
        <input
          type="search"
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={items[active] ? `${id}-${String(active)}` : undefined}
          autoComplete="off"
          value={q}
          maxLength={200}
          placeholder={t('cms.pick.placeholder')}
          onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setAt((active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const x = items[active];
              if (x) onPick(x);
            }
          }}
        />
      </label>
      <ul id={`${id}-list`} role="listbox" aria-label={label}>
        {items.map((x, i) => (
          <li key={x.id} id={`${id}-${String(i)}`} role="option" aria-selected={i === active} onMouseEnter={() => { setAt(i); }} onClick={() => { onPick(x); }}>
            {x.title} <small>{[x.detail.mediaKind && (x.detail.youtube ? 'YouTube' : mediaKind(x.detail.mediaKind)), x.workflow !== 'published' && t(`cms.wf.${x.workflow}`)].filter(Boolean).join(' · ')}</small>
          </li>
        ))}
      </ul>
      {res.isSuccess && items.length === 0 && <p className="muted" role="status">{t('cms.pick.none')}</p>}
    </div>
  );
}
