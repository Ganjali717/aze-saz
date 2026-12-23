import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { queries } from '../../../api/queries';
import { paths } from '../../../app/paths';
import { useI18n } from '../../../i18n/context';
import type { Block, BlockType, PageDoc } from '../../blocks/types';
import { cms, type Principal } from '../api';
import { errorText } from '../errors';
import { Choices, Menu } from '../Menu';
import { QueryError } from '../QueryError';
import { useToast } from '../toastContext';
import { ADDABLE, BLOCKS, HOME_ONLY, SITE_PAGES, builtinPage, cleanPage, countChanges, homeBlocks, missing, newBlock, newId } from './blockModel';
import { BlockForm } from './BlockForm';
import { L10nInput, LangSwitch, type FormLang } from './L10nInput';
import { SiteHead } from './SiteHead';
import { Sortable } from './Sortable';
import { sitePath, useSiteDoc } from './useSiteDoc';

const PagePreview = lazy(() => import('./PagePreview').then((m) => ({ default: m.PagePreview })));

/** A page made of blocks (mockup A20): order, visibility and settings of
 * each, beside the page itself. */
export function PageBuilder({ user, name }: { user: Principal; name: string }) {
  const { t } = useI18n();
  const known = SITE_PAGES.find((p) => p.key === name);
  const own = name.startsWith('s/');
  const home = useQuery({ ...queries.home(), enabled: name === 'home' });
  const builtin = useMemo(() => (name === 'home' ? home.data && homeBlocks(home.data, t) : own ? { title: { az: '' }, blocks: [] } : builtinPage), [name, own, home.data, t]);
  if (user.role !== 'super_admin') return <p className="note">{t('cms.noAccess')}</p>;
  if (!known && !own) return <p className="note" role="alert">{t('cms.site.noPage')}</p>;
  if (home.isError) return <QueryError error={home.error} />;
  if (!builtin) return <p role="status">{t('page.loading')}</p>;
  return <Builder key={name} name={name} at={known?.to ?? `/sehife/${name.slice(2)}`} title={known ? t(known.label) : ''} own={own} builtin={builtin} />;
}

function Builder({ name, at, title, own, builtin }: { name: string; at: string; title: string; own: boolean; builtin: PageDoc }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const go = useNavigate();
  const s = useSiteDoc<PageDoc>(`page:${name}`, builtin, cleanPage);
  const [picked, setPicked] = useState<string | null>(null);
  const [preview, setPreview] = useState(true);
  const [removing, setRemoving] = useState(false);
  if (s.loadError) return <QueryError error={s.loadError} />;
  if (!s.ready) return <p role="status">{t('page.loading')}</p>;
  const { blocks } = s.value;
  const current = blocks.find((b) => b.id === picked) ?? null;
  const setBlocks = (f: (b: Block[]) => Block[]) => { s.edit((v) => ({ ...v, blocks: f(v.blocks) })); };
  const put = (b: Block) => { setBlocks((l) => l.map((x) => (x.id === b.id ? b : x))); };
  const has = (type: BlockType) => blocks.some((b) => b.type === type);
  const types = [...(name === 'home' ? HOME_ONLY : []), ...ADDABLE].filter((x) => !BLOCKS[x].once || !has(x));
  const label = (b: Block) => t(`cms.block.${b.type}`);
  const add = (type: BlockType) => {
    const b = newBlock(type);
    setBlocks((l) => [...l, b]);
    setPicked(b.id);
  };
  const copy = (b: Block) => {
    const twin = { ...b, id: newId() };
    setBlocks((l) => l.flatMap((x) => (x.id === b.id ? [x, twin] : [x])));
    setPicked(twin.id);
  };
  const remove = (b: Block) => {
    const where = blocks.indexOf(b);
    setBlocks((l) => l.filter((x) => x.id !== b.id));
    toast({ text: `${label(b)}: ${t('cms.block.removed')}`, undo: () => { setBlocks((l) => [...l.slice(0, where), b, ...l.slice(where)]); return Promise.resolve(t('cms.block.back')); } });
  };
  const blocked = () => {
    const bad = blocks.find((b) => missing(b).length > 0);
    if (!bad) return false;
    setPicked(bad.id);
    toast({ text: `${label(bad)}: ${t('cms.block.fillFirst')}`, error: true });
    return true;
  };
  const heading = title || s.value.title?.az || at;
  return (
    <>
      <SiteHead state={s} title={heading} note={at} count={countChanges(cleanPage(s.value), cleanPage(s.live))} own={own} blocked={blocked} preview={preview} onPreview={() => { setPreview(!preview); }}>
        {s.doc?.published && (
          <a className="cms-btn" href={at} target="_blank" rel="noopener">
            {t('cms.preview.open')} ↗
          </a>
        )}
      </SiteHead>
      <div className="cms-site-grid">
        <div>
          {own && <PageTexts value={s.value} onChange={(x) => { s.edit((v) => ({ ...v, ...x })); }} />}
          <Sortable items={blocks} idOf={(b) => b.id} nameOf={label} label={t('cms.site.blocks')} onChange={(l) => { setBlocks(() => l); }}>
            {(b) => (
              <div className={`cms-block${b.id === picked ? ' on' : ''}${b.hidden ? ' off' : ''}`}>
                <button type="button" className="cms-block-name" aria-pressed={b.id === picked} onClick={() => { setPicked(b.id); }}>
                  <b>{label(b)}</b>
                  <small>{b.hidden ? t('cms.block.isHidden') : missing(b).length > 0 ? `⚠ ${t('cms.block.fill')}` : (b.heading ?? b.text)?.az ?? t(`cms.block.d.${b.type}`)}</small>
                </button>
                <label className="chk">
                  <input type="checkbox" checked={!b.hidden} onChange={(e) => { put({ ...b, hidden: !e.target.checked }); }} />
                  {t('cms.block.visible')}
                </label>
                {b.type !== 'main' && (
                  <Menu label={<span aria-label={`${t('cms.head.more')}: ${label(b)}`}>⋯</span>}>
                    <Choices
                      options={[...(BLOCKS[b.type].once ? [] : [{ value: 'copy', label: t('cms.block.copy') }]), { value: 'remove', label: t('cms.remove') }]}
                      onChoose={(v) => { if (v === 'copy') copy(b); else remove(b); }}
                    />
                  </Menu>
                )}
              </div>
            )}
          </Sortable>
          {blocks.length === 0 && <p className="muted">{t('cms.site.empty')}</p>}
          <div className="cms-add-block">
            <Menu label={`+ ${t('cms.block.add')}`}>
              <Choices options={types.map((x) => ({ value: x, label: t(`cms.block.${x}`) }))} onChoose={(v) => { add(v as BlockType); }} />
            </Menu>
          </div>
          {own && s.doc && (
            removing ? (
              <p className="cms-site-msg" role="alert">
                {t('cms.site.deleteAsk')}{' '}
                <button
                  type="button"
                  className="cms-btn primary"
                  onClick={() => {
                    cms('DELETE', sitePath(`page:${name}`)).then(
                      () => { toast({ text: t('cms.site.deleted') }); void go(`${paths.cms()}/sehifeler`); },
                      (e: unknown) => { toast({ text: errorText(e, t), error: true }); setRemoving(false); },
                    );
                  }}
                >
                  {t('cms.yes')}
                </button>{' '}
                <button type="button" className="cms-btn" onClick={() => { setRemoving(false); }}>{t('cms.cancel')}</button>
              </p>
            ) : (
              <button type="button" className="cms-btn plain" onClick={() => { setRemoving(true); }}>{t('cms.site.deletePage')}</button>
            )
          )}
        </div>
        <div className="cms-site-side">
          {current ? <BlockForm key={current.id} block={current} title={label(current)} onChange={put} /> : <p className="cms-side-card muted">{t('cms.site.pick')}</p>}
          {preview && (
            <Suspense fallback={null}>
              <PagePreview docKey={`page:${name}`} at={at} value={s.value} key={lang} />
            </Suspense>
          )}
        </div>
      </div>
    </>
  );
}

function PageTexts({ value, onChange }: { value: PageDoc; onChange: (x: Partial<PageDoc>) => void }) {
  const { t } = useI18n();
  const [lang, setLang] = useState<FormLang>('az');
  return (
    <section className="cms-side-card form cms-page-texts" aria-label={t('cms.site.pageTexts')}>
      <div className="cms-side-head">
        <h2>{t('cms.site.pageTexts')}</h2>
        <LangSwitch lang={lang} onLang={setLang} />
      </div>
      <L10nInput label={`${t('cms.site.pageTitle')} *`} lang={lang} max={120} value={value.title} onChange={(title) => { onChange({ title }); }} />
      <L10nInput label={t('cms.site.description')} lang={lang} max={300} long value={value.description} onChange={(description) => { onChange({ description }); }} />
    </section>
  );
}
