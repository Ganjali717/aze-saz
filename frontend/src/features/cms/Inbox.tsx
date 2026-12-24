import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type ItemDoc, type Principal, type Submission } from './api';
import { errorText } from './errors';
import { ExportMenu } from './ExportMenu';
import { ago, when } from './hello';
import { Choices, Menu } from './Menu';
import { SUBMISSION_STATUSES } from './model';
import { useLabel } from './msg';
import { Pagination } from './Pagination';
import { useListUrl, type PageOf } from './paging';
import { QueryError } from './QueryError';
import { thumbURL } from './thumb';
import { useToast } from './toastContext';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, FileText, Play } from '../../components/ui/icons';

const TONE: Record<string, string> = { yeni: 'gold', baxilir: '', cavab: 'ok', qebul: 'ok', redd: 'bad' };
const DRAFTS = ['ashiq', 'hava', 'poem', 'publication', 'archive', 'news', 'media'] as const;
const FILE_TONE: Record<string, string> = { ready: 'ok', failed: 'bad' };

/** «Müraciətlər» (mockup A11): what visitors sent. Plain text only; nothing
 * of it is ever drawn as HTML or published by itself. */
export function Inbox({ user }: { user: Principal }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const url = useListUrl('muraciet', ['form', 'status']);
  const { form, status } = url.values;
  const top = useRef<HTMLUListElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const allowed = user.role !== 'media_archivist';
  const q = useQuery({
    queryKey: ['cms', 'submissions', url.query],
    queryFn: () => cms<PageOf<Submission> & { fresh: number }>('GET', `/cms/submissions?${url.query}`),
    placeholderData: keepPreviousData,
    enabled: allowed,
    // The files are being checked: look again.
    refetchInterval: (x) => (x.state.data?.items.some((s) => s.files.some((f) => ['queued', 'processing', 'scanning'].includes(f.status))) ? 5000 : false),
  });
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const items = q.data?.items ?? [];
  const open = items.find((s) => s.id === picked) ?? items[0];
  const filter = (label: string, value: string, all: { value: string; label: string }[], set: (v: string) => void) => (
    <Menu label={value ? `${label}: ${all.find((x) => x.value === value)?.label ?? value}` : label} active={value !== ''}>
      <Choices value={value} options={[{ value: '', label: t('cms.filter.all') }, ...all]} onChoose={(v) => { set(v); setPicked(null); }} />
    </Menu>
  );
  return (
    <>
      <div className="cms-site-head">
        <div>
          <p role="status">{q.data ? t('cms.inbox.fresh').replace('{n}', String(q.data.fresh)) : ' '}</p>
          <h1 className="cms-title">{t('cms.inbox.title')}</h1>
        </div>
        <div className="cms-moves">
          <ExportMenu list="muraciet" total={q.data?.total} filter={url.filter} />
          {filter(t('cms.inbox.form'), form, [{ value: 'material', label: t('cms.inbox.material') }, { value: 'contact', label: t('top.contact') }], (v) => { url.set({ form: v }); })}
          {filter(t('cms.filter.workflow'), status, SUBMISSION_STATUSES.map((s) => ({ value: s, label: lbl(`cms.inbox.${s}`, s) })), (v) => { url.set({ status: v }); })}
        </div>
      </div>
      <QueryError error={q.error} />
      {q.isPending && <div className="cms-side-card cms-wait" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i} className="skeleton" />)}</div>}
      {q.data?.total === 0 && <p className="cms-side-card muted">{t('cms.inbox.empty')}</p>}
      {open && (
        <div className="cms-inbox">
          <ul ref={top} tabIndex={-1} aria-label={t('cms.inbox.title')} aria-busy={q.isPlaceholderData}>
            {items.map((s) => (
              <li key={s.id}>
                <button type="button" aria-pressed={s === open} onClick={() => { setPicked(s.id); }}>
                  <span>
                    <small>{s.form === 'material' ? s.materialType || t('cms.inbox.material') : t('top.contact')}</small>
                    <b>{s.subject || s.message.slice(0, 80)}</b>
                    <small>{s.name}</small>
                  </span>
                  <span>
                    <time dateTime={s.createdAt} title={when(s.createdAt)}>{ago(s.createdAt, new Date()).text}</time>
                    <span className={`cms-tag ${TONE[s.status] ?? ''}`}>{lbl(`cms.inbox.${s.status}`, s.status)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Entry key={open.id} s={open} />
        </div>
      )}
      <Pagination page={url.page} size={url.size} total={q.data?.total} onPage={url.setPage} onSize={url.setSize} top={top} settled={q.isSuccess && !q.isPlaceholderData} />
      <p className="muted">{t('cms.inbox.note')}</p>
    </>
  );
}

function Entry({ s }: { s: Submission }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const qc = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const act = async (f: () => Promise<string>) => {
    setBusy(true);
    setError('');
    setRefusing(false);
    try {
      const text = await f();
      await Promise.all([qc.invalidateQueries({ queryKey: ['cms', 'submissions'] }), qc.invalidateQueries({ queryKey: cmsKeys.dashboard })]);
      toast({ text });
    } catch (e) {
      setError(errorText(e, t));
    }
    setBusy(false);
  };
  const set = (status: string) => act(async () => { await cms('PUT', `/cms/submissions/${s.id}`, { status }); return `${t('cms.inbox.now')}: ${lbl(`cms.inbox.${status}`, status)}`; });
  const draft = (kind: string) => act(async () => { await cms<ItemDoc>('POST', `/cms/submissions/${s.id}/draft`, { kind }); return t('cms.inbox.drafted'); });
  const reply = `mailto:${encodeURIComponent(s.email)}?subject=${encodeURIComponent(`Re: ${s.subject || t('cms.brand')}`)}`;
  return (
    <section className="cms-side-card cms-entry" aria-labelledby="muraciet">
      <h2 id="muraciet">{s.subject || s.materialType || t('cms.inbox.material')}</h2>
      <p className="muted">
        {s.name} · {when(s.createdAt)}
      </p>
      <p className="cms-msg">{s.message}</p>
      {s.files.length > 0 && (
        <ul className="cms-entry-files" aria-label={t('cms.inbox.files')}>
          {s.files.map((f) => (
            <li key={f.mediaId}>
              {f.kind === 'image' && f.status === 'ready' ? <img src={thumbURL(f.mediaId, 320)} alt="" width={48} height={48} loading="lazy" /> : <span aria-hidden="true"><Icon of={f.kind === 'audio' || f.kind === 'video' ? Play : FileText} /></span>}
              <span>
                <Link to={`${paths.cms()}/material/media/${encodeURIComponent(f.mediaId)}`}>{f.name}</Link>
                <span className={`cms-tag ${FILE_TONE[f.status] ?? 'gold'}`}>
                  {f.scan === 'clean' ? t('cms.inbox.clean') : f.status === 'failed' ? t('cms.inbox.fileFailed') : f.status === 'ready' ? t('cms.inbox.ready') : t('cms.inbox.checking')}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="cms-site-msg" role="alert">{error}</p>}
      <div className="cms-entry-acts">
        {s.draftId ? (
          <Link className="cms-btn dark" to={`${paths.cms()}/material/${s.draftKind ?? ''}/${encodeURIComponent(s.draftId)}`}>{t('cms.inbox.openDraft')}<Icon of={ArrowRight} size={16} side="after" /></Link>
        ) : (
          <Menu primary label={t('cms.inbox.draft')}>
            <Choices options={DRAFTS.map((k) => ({ value: k, label: t(`cms.kind.${k}`) }))} onChoose={(k) => void draft(k)} />
          </Menu>
        )}
        {/* The editor's own mail: the site sends none. */}
        <a className="cms-btn" href={reply} onClick={() => { if (s.status === 'yeni' || s.status === 'baxilir') void set('cavab'); }}>{t('cms.inbox.reply')}</a>
        {s.status !== 'redd' && <button type="button" className="cms-btn bad" disabled={busy} onClick={() => { setRefusing(true); }}>{t('cms.inbox.refuse')}</button>}
        {s.status === 'yeni' && <button type="button" className="cms-btn plain" disabled={busy} onClick={() => void set('baxilir')}>{t('cms.inbox.take')}</button>}
      </div>
      {refusing && (
        <p className="cms-site-msg" role="alert">
          {t(s.files.length > 0 ? 'cms.inbox.refuseFiles' : 'cms.inbox.refuseAsk')}{' '}
          <button type="button" autoFocus className="cms-btn primary" onClick={() => void set('redd')}>{t('cms.yes')}</button>{' '}
          <button type="button" className="cms-btn" onClick={() => { setRefusing(false); }}>{t('cms.cancel')}</button>
        </p>
      )}
      <p className="muted">{t(s.form === 'material' ? 'cms.inbox.consent' : 'cms.inbox.consentContact')}</p>
    </section>
  );
}
