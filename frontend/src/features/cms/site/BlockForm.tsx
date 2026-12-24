import { lazy, Suspense, useState } from 'react';
import { useI18n } from '../../../i18n/context';
import type { Block } from '../../blocks/types';
import type { NavLinkDoc } from '../../nav/applyMenu';
import type { Kind } from '../model';
import { useLabel } from '../msg';
import { RefChips } from '../RefChips';
import { BLOCKS, LIST_KINDS, TINTABLE, missing, type BlockField } from './blockModel';
import { L10nInput, LangSwitch, type FormLang } from './L10nInput';
import { Icon } from '../../../components/ui/Icon';
import { X } from '../../../components/ui/icons';

const RichEditor = lazy(() => import('../rich/RichEditor'));

/** The settings of one block (the right side of mockup A20). */
export function BlockForm({ block: b, title, onChange }: { block: Block; title: string; onChange: (b: Block) => void }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const [lang, setLang] = useState<FormLang>('az');
  const { fields, needs } = BLOCKS[b.type];
  const left = missing(b);
  const set = (x: Partial<Block>) => { onChange({ ...b, ...x }); };
  const name = (f: BlockField) => `${t(`cms.block.f.${f}`)}${needs.includes(f) ? ' *' : ''}`;
  const texts = fields.some((f) => ['eyebrow', 'heading', 'text', 'author', 'rich', 'buttons'].includes(f));
  const field = (f: BlockField) => {
    switch (f) {
      case 'eyebrow':
        return <L10nInput key={f} label={name(f)} lang={lang} max={60} value={b.eyebrow} onChange={(eyebrow) => { set({ eyebrow }); }} />;
      case 'heading':
        return <L10nInput key={f} label={name(f)} lang={lang} max={160} value={b.heading} placeholder={b.type === 'home-hero' || b.type === 'hero' ? t('cms.block.emphasis') : undefined} onChange={(heading) => { set({ heading }); }} />;
      case 'text':
        return <L10nInput key={f} label={name(f)} lang={lang} max={1000} long value={b.text} onChange={(text) => { set({ text }); }} />;
      case 'author':
        return <L10nInput key={f} label={name(f)} lang={lang} max={160} value={b.author} onChange={(author) => { set({ author }); }} />;
      case 'rich':
        return (
          <Suspense key={`${f}-${lang}`} fallback={<p role="status">{t('page.loading')}</p>}>
            <RichEditor
              label={name(f)}
              doc={b.rich?.[lang]}
              plain=""
              disabled={false}
              onChange={(doc, plain) => {
                const rest = Object.fromEntries(Object.entries(b.rich ?? {}).filter(([l]) => l !== lang));
                set({ rich: plain.trim() || doc.content?.some((x) => x.type === 'media') ? { ...rest, [lang]: doc } : rest });
              }}
            />
          </Suspense>
        );
      case 'media':
        return <RefChips key={f} label={name(f)} kind="media" one={b.type !== 'gallery'} ids={b.media ?? []} onChange={(media) => { set({ media }); }} />;
      case 'kind':
        return (
          <label key={f}>
            {name(f)}
            <select value={b.kind ?? ''} onChange={(e) => { set({ kind: e.target.value, ...(b.type === 'featured' ? { items: [] } : {}) }); }}>
              {LIST_KINDS.map((k) => <option key={k} value={k}>{lbl(`cms.kind.${k}`, k)}</option>)}
            </select>
          </label>
        );
      case 'items':
        return b.type === 'home-hero' ? (
          <RefChips key={f} label={t('cms.block.nowPlaying')} kind="hava" one ids={b.items ?? []} onChange={(items) => { set({ items }); }} />
        ) : b.type === 'lineage' ? (
          <RefChips key={f} label={t('cms.block.middle')} kind="ashiq" one ids={b.items ?? []} onChange={(items) => { set({ items }); }} />
        ) : (
          <RefChips key={f} label={name(f)} kind={(b.kind ?? 'ashiq') as Kind} ids={b.items ?? []} onChange={(items) => { set({ items }); }} />
        );
      case 'limit':
        return (
          <label key={f}>
            {name(f)}
            <input type="number" min={1} max={24} value={b.limit ?? ''} onChange={(e) => { set({ limit: Math.min(24, Math.max(0, Math.round(Number(e.target.value)))) || undefined }); }} />
          </label>
        );
      case 'sort':
        return (
          <label key={f}>
            {name(f)}
            <select value={b.sort ?? 'new'} onChange={(e) => { set({ sort: e.target.value as 'new' | 'title' }); }}>
              <option value="new">{t('cms.block.sort.new')}</option>
              <option value="title">{t('cms.block.sort.title')}</option>
            </select>
          </label>
        );
      case 'level':
        return (
          <label key={f}>
            {name(f)}
            <select value={b.level ?? 'info'} onChange={(e) => { set({ level: e.target.value as 'info' | 'warning' }); }}>
              <option value="info">{t('cms.block.level.info')}</option>
              <option value="warning">{t('cms.block.level.warning')}</option>
            </select>
          </label>
        );
      case 'buttons':
        return <Buttons key={f} label={name(f)} lang={lang} max={['featured', 'list', 'news', 'banner'].includes(b.type) ? 1 : 3} value={b.buttons ?? []} onChange={(buttons) => { set({ buttons }); }} />;
      case 'lines':
        return <Lines key={f} label={name(f)} value={b.lines ?? []} onChange={(lines) => { set({ lines }); }} />;
    }
  };
  return (
    <section className="cms-side-card form" aria-labelledby="blok-forma">
      <div className="cms-side-head">
        <h2 id="blok-forma">{title}</h2>
        {texts && <LangSwitch lang={lang} onLang={setLang} />}
      </div>
      {left.length > 0 && (
        <p className="cms-missing" role="status">
          {t('cms.block.fill')}: {left.map((f) => t(`cms.block.f.${f}`)).join(', ')}
        </p>
      )}
      {fields.length === 0 && <p className="muted">{t(b.type === 'main' ? 'cms.block.mainNote' : 'cms.block.noSettings')}</p>}
      {fields.map(field)}
      {TINTABLE.includes(b.type) && (
        <label className="chk">
          <input type="checkbox" checked={b.tinted ?? false} onChange={(e) => { set({ tinted: e.target.checked }); }} />
          {t('cms.block.tinted')}
        </label>
      )}
    </section>
  );
}

export function Buttons({ label, value, lang, max, onChange }: { label: string; value: NavLinkDoc[]; lang: FormLang; max: number; onChange: (v: NavLinkDoc[]) => void }) {
  const { t } = useI18n();
  const put = (i: number, x: Partial<NavLinkDoc>) => { onChange(value.map((l, j) => (j === i ? { ...l, ...x } : l))); };
  return (
    <fieldset className="cms-buttons">
      <legend>{label}</legend>
      {value.map((l, i) => (
        <div key={i}>
          <L10nInput label={`${t('cms.menus.label')} ${String(i + 1)}`} lang={lang} max={60} value={l.label} onChange={(v) => { put(i, { label: v ?? { az: '' } }); }} />
          <label>
            {t('cms.menus.to')} {String(i + 1)}
            <input value={l.to} maxLength={300} placeholder="/havalar · https://…" onChange={(e) => { put(i, { to: e.target.value }); }} />
          </label>
          <button type="button" className="cms-btn plain" aria-label={`${t('cms.remove')}: ${l.label.az || String(i + 1)}`} onClick={() => { onChange(value.filter((_, j) => j !== i)); }}><Icon of={X} /></button>
        </div>
      ))}
      {value.length < max && (
        <button type="button" className="cms-btn" onClick={() => { onChange([...value, { label: { az: '' }, to: '' }]); }}>
          + {t('cms.menus.addLink')}
        </button>
      )}
    </fieldset>
  );
}

function Lines({ label, value, onChange }: { label: string; value: { text: string; poemId: string }[]; onChange: (v: { text: string; poemId: string }[]) => void }) {
  const { t } = useI18n();
  const put = (i: number, x: Partial<{ text: string; poemId: string }>) => { onChange(value.map((l, j) => (j === i ? { ...l, ...x } : l))); };
  return (
    <fieldset className="cms-buttons">
      <legend>{label}</legend>
      <p className="muted">{t('cms.block.linesNote')}</p>
      {value.map((l, i) => (
        <div key={i}>
          <label>
            {t('cms.block.line')} {String(i + 1)}
            <textarea rows={2} maxLength={300} value={l.text} onChange={(e) => { put(i, { text: e.target.value }); }} />
          </label>
          <RefChips label={t('cms.block.linePoem')} kind="poem" one ids={l.poemId ? [l.poemId] : []} onChange={(ids) => { put(i, { poemId: ids[0] ?? '' }); }} />
          <button type="button" className="cms-btn plain" aria-label={`${t('cms.remove')}: ${t('cms.block.line')} ${String(i + 1)}`} onClick={() => { onChange(value.filter((_, j) => j !== i)); }}><Icon of={X} /></button>
        </div>
      ))}
      {value.length < 100 && (
        <button type="button" className="cms-btn" onClick={() => { onChange([...value, { text: '', poemId: '' }]); }}>
          + {t('cms.block.addLine')}
        </button>
      )}
    </fieldset>
  );
}
