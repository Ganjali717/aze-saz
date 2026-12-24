import { useState } from 'react';
import { Icon } from '../../../components/ui/Icon';
import { RefreshCw, X } from '../../../components/ui/icons';
import { useI18n } from '../../../i18n/context';
import { ItemPicker } from '../ItemPicker';
import type { LinkForm, LinkType } from './model';

const TYPES: LinkType[] = ['teacher_of', 'family_of', 'peer_of'];

/** Who, how, by which source. The end that is not known yet is chosen by name. */
export function LinkEditor({ start, name, busy, error, onSave, onClose }: { start: LinkForm; name: (id: string) => string; busy: boolean; error: string; onSave: (f: LinkForm) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [f, setF] = useState(start);
  const set = (x: Partial<LinkForm>) => { setF((v) => ({ ...v, ...x })); };
  const ends = t(`cms.tree.ends.${f.type}`).split('|');
  const side = (end: 'from' | 'to', label: string) => {
    const other = end === 'from' ? f.to : f.from;
    return f[end] ? (
      <p className="cms-tree-end">
        <small>{label}</small>
        <b>{name(f[end])}</b>
        <button type="button" className="cms-btn plain" aria-label={`${t('cms.tree.other')}: ${label}`} onClick={() => { set({ [end]: '' }); }}><Icon of={X} /></button>
      </p>
    ) : (
      <ItemPicker kind="ashiq" label={label} only={(x) => x.id !== other} onPick={(x) => { set({ [end]: x.id }); }} />
    );
  };
  const ready = f.from && f.to && f.sourceId;
  return (
    <form className="cms-side-card form cms-tree-form" aria-label={t(f.id ? 'cms.tree.edit' : 'cms.tree.add')} onSubmit={(e) => { e.preventDefault(); if (ready) onSave(f); }}>
      <h2>{t(f.id ? 'cms.tree.edit' : 'cms.tree.add')}</h2>
      {f.snippet && <blockquote>{f.snippet}</blockquote>}
      <label>
        {t('cms.tree.type')}
        <select value={f.type} onChange={(e) => { set({ type: e.target.value as LinkType }); }}>
          {TYPES.map((x) => <option key={x} value={x}>{t(`cms.tree.type.${x}`)}</option>)}
        </select>
      </label>
      {side('from', ends[0] ?? '')}
      {f.from && f.to && <button type="button" className="cms-btn" onClick={() => { set({ from: f.to, to: f.from }); }}><Icon of={RefreshCw} side="before" />{t('cms.tree.swap')}</button>}
      {side('to', ends[1] ?? '')}
      {f.sourceId ? (
        <p className="cms-tree-end">
          <small>{t('cms.tree.source')}</small>
          <b>{f.sourceTitle || name(f.sourceId)}</b>
          <button type="button" className="cms-btn plain" aria-label={`${t('cms.tree.other')}: ${t('cms.tree.source')}`} onClick={() => { set({ sourceId: '', sourceTitle: '' }); }}><Icon of={X} /></button>
        </p>
      ) : (
        <ItemPicker kind="source" label={`${t('cms.tree.source')} *`} onPick={(x) => { set({ sourceId: x.id, sourceTitle: x.title }); }} />
      )}
      <div className="cms-tree-two">
        <label>
          {t('cms.tree.page')}
          <input maxLength={60} value={f.page} onChange={(e) => { set({ page: e.target.value }); }} />
        </label>
        <label>
          {t('cms.tree.years')}
          <input maxLength={60} value={f.years} onChange={(e) => { set({ years: e.target.value }); }} />
        </label>
      </div>
      <fieldset className="cms-tree-sure">
        <legend>{t('cms.tree.sure')}</legend>
        {(['confirmed', 'checking'] as const).map((s) => (
          <label key={s} className="check">
            <input type="radio" name="sure" checked={f.status === s} onChange={() => { set({ status: s }); }} />
            {t(`cms.tree.sure.${s}`)}
          </label>
        ))}
      </fieldset>
      <label>
        {t('cms.tree.note')}
        <textarea rows={2} maxLength={500} value={f.note} onChange={(e) => { set({ note: e.target.value }); }} />
      </label>
      {error && <p className="note pom" role="alert">{error}</p>}
      {!ready && <p className="muted">{t('cms.tree.needs')}</p>}
      <div className="cms-head-actions">
        <button type="submit" className="cms-btn primary" disabled={!ready || busy}>{t(f.snippet ? 'cms.tree.accept' : 'cms.save')}</button>
        <button type="button" className="cms-btn" onClick={onClose}>{t('cms.cancel')}</button>
      </div>
    </form>
  );
}
