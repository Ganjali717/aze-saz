import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { FileDrop } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type ItemDoc, type Principal, type Workflow } from './api';
import { errorText } from './errors';
import { ExportMenu } from './ExportMenu';
import { num } from './hello';
import { MediaFilePanel } from './MediaFilePanel';
import { useLabel } from './msg';
import { canEdit } from './model';
import { thumbURL } from './thumb';
import { useToast } from './toastContext';
import { Pagination } from './Pagination';
import { useListUrl, useSearchBox, type PageOf } from './paging';
import { send } from './useBulk';
import { UnfinishedUploads } from './UnfinishedUploads';
import { MEDIA_ACCEPT, MEDIA_MAX } from './upload';
import { useMediaDrop } from './useMediaDrop';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, AudioLines, Play, Upload, X } from '../../components/ui/icons';

type MediaKind = 'audio' | 'video' | 'image' | 'document';

interface Tile {
  id: string;
  title: string;
  kind: MediaKind;
  durationSec: number | null;
  youtube: boolean;
  workflow: Workflow;
  rights: string;
  folderId: string | null;
  status: '' | 'queued' | 'processing' | 'scanning' | 'ready' | 'failed';
  error?: string;
}
interface Folder {
  id: string;
  name: string;
  count: number;
}
interface Page extends PageOf<Tile> {
  kinds: Partial<Record<MediaKind, number>>;
  folders: Folder[];
}

const KINDS: readonly MediaKind[] = ['image', 'audio', 'video', 'document'];
const busy = (x: Tile) => ['queued', 'processing', 'scanning'].includes(x.status);
const clock = (s: number) => `${String(Math.floor(s / 60))}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** «Media kitabxanası» (mockup A19): folders, tiles with the state of each
 * file, and the chosen file with its texts and places of use. */
export function MediaLibrary({ user }: { user: Principal }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const qc = useQueryClient();
  const toast = useToast();
  const url = useListUrl('media', ['kind', 'folder', 'q']);
  const where = url.values;
  const setWhere = (to: { kind?: MediaKind; folder?: string }) => { url.set({ kind: to.kind ?? '', folder: to.folder ?? '' }); };
  const search = useSearchBox(where.q, (q) => { url.set({ q }); });
  const top = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState('');
  // Another filter or page starts anew; `all`: everything under the filter.
  const [choice, setChoice] = useState<{ query: string; ids: ReadonlySet<string>; all?: boolean }>({ query: url.query, ids: new Set() });
  if (choice.query !== url.query) setChoice({ query: url.query, ids: new Set() });
  const chosen = choice.ids;
  const setChosen = (ids: ReadonlySet<string>) => { setChoice({ query: url.query, ids }); };
  const [failed, setFailed] = useState('');
  const may = canEdit(user.role, 'media');
  const drop = useMediaDrop();
  const zone = useRef<HTMLElement>(null);

  const q = useQuery({
    queryKey: [...cmsKeys.library, url.query],
    queryFn: () => cms<Page>('GET', `/cms/library?${url.query}`),
    placeholderData: keepPreviousData,
    // While files are checked or re-encoded.
    refetchInterval: (x) => (x.state.data?.items.some(busy) ? 4000 : false),
  });
  const first = q.data;
  const items = first?.items ?? [];
  const many = first?.total ?? 0;
  const whole = items.length > 0 && items.every((x) => chosen.has(x.id));
  const n = choice.all ? many : chosen.size;
  const total = KINDS.reduce((n, k) => n + (first?.kinds[k] ?? 0), 0);
  const refresh = () => qc.invalidateQueries({ queryKey: cmsKeys.library });

  const act = async (fn: () => Promise<unknown>) => {
    setFailed('');
    try {
      await fn();
      await refresh();
    } catch (e) {
      setFailed(errorText(e, t));
    }
  };
  const move = (folderId: string | null) =>
    act(async () => {
      await cms('POST', '/cms/library/move', { ...(choice.all ? { filter: url.filter } : { ids: [...chosen] }), folderId });
      setChosen(new Set());
      toast({ text: t('cms.lib.moved') });
    });
  const trash = () =>
    act(async () => {
      const res = await send(choice.all ? { library: url.filter } : [...chosen].map((id) => ({ kind: 'media', id })), { action: 'trash' });
      setChosen(new Set());
      setOpen('');
      toast({
        text: t('cms.lib.trashed').replace('{n}', String(res.done.length)),
        undo: res.done.length
          ? async () => {
              await send(res.done, { action: 'restore' });
              await refresh();
              return t('cms.trash.restored');
            }
          : undefined,
      });
      if (res.failed.length) setFailed(`${t('cms.lib.notTrashed')} ${res.failed.map((f) => f.title).join(', ')}`);
    });
  const state = (x: Tile) => {
    if (x.youtube) return { cls: 'ready', text: t('cms.lib.ready') };
    if (x.status === 'failed') return { cls: 'bad', text: `${t('cms.job.failed')}: ${lbl(`cms.jobError.${x.error ?? ''}`, t('cms.new.failed'))}` };
    if (x.status === 'ready') return { cls: 'ready', text: t('cms.lib.ready') };
    if (x.status === '') return { cls: 'none', text: t('cms.lib.noFile') };
    return { cls: 'busy', text: lbl(`cms.job.${x.status}`, x.status) };
  };
  const place = (label: string, n: number, to: { kind?: MediaKind; folder?: string }, extra?: React.ReactNode) => (
    <li key={label}>
      <button type="button" aria-pressed={where.kind === (to.kind ?? '') && where.folder === (to.folder ?? '')} onClick={() => { setWhere(to); }}>
        <span>{label}</span> <small>{num(n)}</small>
      </button>
      {extra}
    </li>
  );
  const folder = first?.folders.find((f) => f.id === where.folder);

  return (
    <>
      <div className="cms-page-head">
        <div>
          <p>{t('cms.lib.count').replace('{n}', num(total))}</p>
          <h1 className="cms-title">{t('cms.lib.title')}</h1>
        </div>
        <div className="cms-moves">
          <ExportMenu list="media" total={q.data?.total} filter={url.filter} only={choice.all ? [] : [...chosen].map((id) => `media/${id}`)} />
        {may && (
          <>
            <Link className="cms-btn" to={`${paths.cms()}/yeni/media`}>
              <Icon of={Play} size={16} side="before" />
              {t('cms.lib.youtube')}
            </Link>
            <button type="button" className="cms-btn primary" onClick={() => { zone.current?.querySelector('input')?.click(); }}>
              <Icon of={Upload} size={16} side="before" />
              {t('cms.lib.upload')}
            </button>
          </>
        )}
        </div>
      </div>
      {may && (
        <section ref={zone} aria-label={t('cms.lib.upload')} className="cms-lib-drop">
          <UnfinishedUploads busy={drop.files.some((f) => f.status === 'uploading')} />
          <FileDrop accept={MEDIA_ACCEPT} types={t('cms.media.types')} maxSize={MEDIA_MAX} multiple files={drop.files} onFiles={(f) => { drop.add(f, () => void refresh()); }} onRemove={drop.remove} />
        </section>
      )}
      {failed && <p className="note pom" role="alert">{failed}</p>}
      {q.isError && <p className="note pom" role="alert">{errorText(q.error, t)}</p>}
      <div className={open ? 'cms-lib with-file' : 'cms-lib'}>
        <nav aria-label={t('cms.lib.folders')}>
          <ul className="cms-lib-folders">
            {place(t('cms.lib.all'), total, {})}
            {KINDS.map((k) => place(t(`cms.lib.kind.${k}`), first?.kinds[k] ?? 0, { kind: k }))}
            {first?.folders.map((f) => place(f.name, f.count, { folder: f.id }))}
          </ul>
          {may && (
            <FolderForm
              key={folder?.id ?? ''}
              folder={folder}
              onSave={(name) => act(() => (folder ? cms('PUT', `/cms/folders/${folder.id}`, { name }) : cms('POST', '/cms/folders', { name })))}
              onDelete={() => {
                if (!folder || !window.confirm(t('cms.lib.deleteFolder').replace('{name}', folder.name))) return;
                setWhere({});
                void act(() => cms('DELETE', `/cms/folders/${folder.id}`));
              }}
              onNew={() => { setWhere({}); }}
            />
          )}
        </nav>
        <div className="cms-lib-main">
          <label className="cms-lib-search">
            <span className="sr-only">{t('cms.lib.search')}</span>
            <input type="search" placeholder={t('cms.lib.search')} value={search.text} maxLength={200} onChange={(e) => { search.type(e.target.value); }} />
          </label>
          {chosen.size > 0 && (
            <div className="cms-lib-bulk" role="toolbar" aria-label={t('cms.lib.chosen').replace('{n}', num(n))}>
              <b role="status">{choice.all ? t('cms.bulk.allChosen').replace('{n}', num(n)) : t('cms.lib.chosen').replace('{n}', num(n))}</b>
              {whole && !choice.all && many > items.length && (
                <button type="button" className="linkish" onClick={() => { setChoice({ ...choice, all: true }); }}>{t('cms.bulk.everything').replace('{n}', num(many))}</button>
              )}
              <select className="sel" aria-label={t('cms.lib.moveTo')} value="" onChange={(e) => void move(e.target.value === '-' ? null : e.target.value)}>
                <option value="">{t('cms.lib.moveTo')}…</option>
                {first?.folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
                <option value="-">{t('cms.lib.noFolder')}</option>
              </select>
              {(user.role === 'super_admin' || user.role === 'science_editor') && (
                <button type="button" className="cms-btn" onClick={() => { if (window.confirm(t('cms.lib.confirmTrash'))) void trash(); }}>
                  {t('cms.delete')}
                </button>
              )}
              <button type="button" className="cms-btn" onClick={() => { setChosen(new Set()); }}>
                {t('cms.lib.unchoose')}
              </button>
            </div>
          )}
          {may && items.length > 0 && (
            <label className="cms-lib-page">
              <input
                type="checkbox"
                checked={whole}
                ref={(el) => { if (el) el.indeterminate = chosen.size > 0 && !whole; }}
                onChange={() => { setChosen(new Set(whole ? [] : items.map((x) => x.id))); }}
              />
              {t('cms.bulk.all').replace('{n}', num(items.length))}
            </label>
          )}
          <ul ref={top} tabIndex={-1} aria-label={t('cms.lib.title')} aria-busy={q.isPending || q.isPlaceholderData} className="cms-tiles">
            {q.isPending && Array.from({ length: 8 }, (_, i) => <li key={i} aria-hidden="true" className="wait"><span className="skeleton" /></li>)}
            {items.map((x) => {
              const s = state(x);
              return (
                <li key={x.id} className={x.id === open ? 'on' : undefined}>
                  <button type="button" className="face" aria-pressed={x.id === open} onClick={() => { setOpen(x.id === open ? '' : x.id); }}>
                    <Art tile={x} />
                    <b>{x.title}</b>
                    <span className={`state ${s.cls}`}>
                      <i className="cms-dot" aria-hidden="true" />
                      {s.text}
                    </span>
                  </button>
                  {may && (
                    <input
                      type="checkbox"
                      aria-label={`${t('cms.lib.choose')}: ${x.title}`}
                      checked={chosen.has(x.id)}
                      onChange={(e) => {
                        const next = new Set(chosen);
                        if (e.target.checked) next.add(x.id);
                        else next.delete(x.id);
                        setChosen(next);
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <Pagination page={url.page} size={url.size} total={q.data?.total} onPage={url.setPage} onSize={url.setSize} top={top} settled={q.isSuccess && !q.isPlaceholderData} />
          {q.data?.total === 0 && <p className="muted" role="status">{t('cms.lib.empty')}</p>}
        </div>
        {open && <FilePanel key={open} id={open} user={user} may={may} onSaved={() => void refresh()} onClose={() => { setOpen(''); }} />}
      </div>
    </>
  );
}

function Art({ tile: x }: { tile: Tile }) {
  const [bad, setBad] = useState(false);
  const hasPicture = x.youtube || x.kind === 'image' || x.kind === 'video';
  // The picture appears when the file becomes ready.
  if (hasPicture && !bad && (x.youtube || x.status === 'ready')) return <img src={thumbURL(x.id, 320)} alt="" loading="lazy" onError={() => { setBad(true); }} />;
  const sign = x.youtube ? <><Icon of={Play} size={16} solid side="before" />YouTube</> : x.kind === 'audio' ? <><Icon of={AudioLines} size={16} side="before" />{x.durationSec ? clock(x.durationSec) : ''}</> : x.kind === 'video' ? 'Video' : x.kind === 'document' ? 'PDF' : 'Foto';
  return <span className={`art ${x.youtube ? 'video' : x.kind}`} aria-hidden="true">{sign}</span>;
}

function FolderForm({ folder, onSave, onDelete, onNew }: { folder?: Folder; onSave: (name: string) => Promise<void>; onDelete: () => void; onNew: () => void }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(folder?.name ?? '');
  if (!editing) {
    return (
      <div className="cms-lib-foldacts">
        {folder && (
          <>
            <button type="button" className="linkish" onClick={() => { setEditing(true); }}>{t('cms.lib.rename')}</button>
            <button type="button" className="linkish" onClick={onDelete}>{t('cms.lib.removeFolder')}</button>
          </>
        )}
        <button type="button" className="linkish" onClick={() => { if (folder) onNew(); else setEditing(true); }}>+ {t('cms.lib.newFolder')}</button>
      </div>
    );
  }
  return (
    <form
      className="cms-lib-foldacts form"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave(name).then(() => { setEditing(false); if (!folder) setName(''); });
      }}
    >
      <input autoFocus aria-label={t('cms.lib.folderName')} placeholder={t('cms.lib.folderName')} value={name} maxLength={60} required onChange={(e) => { setName(e.target.value); }} />
      <button className="cms-btn">{t('cms.save')}</button>
      <button type="button" className="linkish" onClick={() => { setEditing(false); }}>{t('cms.lib.unchoose')}</button>
    </form>
  );
}

const TEXTS = ['title', 'author', 'license', 'licenseUrl', 'sourceUrl', 'recordedAt'] as const;

// The chosen file: its texts, where it is used, a new file in its place.
function FilePanel({ id, user, may, onSaved, onClose }: { id: string; user: Principal; may: boolean; onSaved: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const qc = useQueryClient();
  const toast = useToast();
  const box = useRef<HTMLElement>(null);
  const doc = useQuery({ queryKey: cmsKeys.item('media', id), queryFn: () => cms<ItemDoc>('GET', `/cms/items/media/${encodeURIComponent(id)}`) });
  const usage = useQuery({
    queryKey: ['cms', 'usage', id],
    queryFn: () => cms<{ items: { kind: string; id: string; title: string; how: string }[] }>('GET', `/cms/media/${encodeURIComponent(id)}/usage`),
  });
  const [typed, setTyped] = useState<Partial<Record<(typeof TEXTS)[number], string>>>({});
  const [failed, setFailed] = useState('');
  const [picture, setPicture] = useState(true);
  useEffect(() => { if (window.matchMedia('(max-width: 1099px)').matches) box.current?.scrollIntoView({ block: 'start' }); }, []);
  const d = doc.data;
  const value = (k: (typeof TEXTS)[number]) => typed[k] ?? (typeof d?.fields[k] === 'string' ? d.fields[k] : '');
  const save = async () => {
    if (!d) return;
    setFailed('');
    try {
      const texts = Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, v.trim() || (k === 'title' ? '' : null)]));
      const saved = await cms<ItemDoc>('PUT', `/cms/items/media/${encodeURIComponent(id)}`, { fields: { ...d.fields, ...texts }, editorial: { ...d.editorial, unknown: d.editorial.unknown ?? [] }, rev: d.rev });
      qc.setQueryData(cmsKeys.item('media', id), saved);
      setTyped({});
      onSaved();
      toast({ text: t('cms.saved') });
    } catch (e) {
      setFailed(errorText(e, t));
    }
  };
  const used = usage.data?.items ?? [];
  return (
    <aside ref={box} className="cms-lib-file panel" aria-label={t('cms.lib.file')}>
      <button type="button" className="close" aria-label={t('cms.lib.closeFile')} onClick={onClose}><Icon of={X} /></button>
      {doc.isError && <p className="note pom" role="alert">{errorText(doc.error, t)}</p>}
      {d && (
        <>
          {picture && <img className="big" src={thumbURL(id, 640)} alt="" onError={() => { setPicture(false); }} />}
          <h2>{value('title')}</h2>
          <p>
            <Link to={`${paths.cms()}/material/media/${encodeURIComponent(id)}`}>{t('cms.lib.full')}<Icon of={ArrowRight} size={16} side="after" /></Link>
          </p>
          <fieldset disabled={!may} className="form">
            <legend className="sr-only">{t('cms.fields')}</legend>
            {TEXTS.map((k) => (
              <label key={k}>
                {lbl(`cms.f.${k}`, k)}
                <input value={value(k)} onChange={(e) => { setTyped({ ...typed, [k]: e.target.value }); }} />
              </label>
            ))}
            {failed && <p className="note pom" role="alert">{failed}</p>}
            <button type="button" className="cms-btn next" disabled={Object.keys(typed).length === 0} onClick={() => void save()}>
              {t('cms.save')}
            </button>
          </fieldset>
          <h3>{used.length > 0 ? t('cms.lib.used').replace('{n}', String(used.length)) : t('cms.lib.unused')}</h3>
          <ul>
            {used.map((u) => (
              <li key={`${u.kind}/${u.id}/${u.how}`}>
                <Link to={`${paths.cms()}/material/${u.kind}/${encodeURIComponent(u.id)}`}>{u.title || u.id}</Link> <small className="muted">· {lbl(`cms.lib.how.${u.how}`, u.how)}</small>
              </li>
            ))}
          </ul>
          {!d.fields.youtube && <MediaFilePanel id={id} user={user} />}
        </>
      )}
    </aside>
  );
}
