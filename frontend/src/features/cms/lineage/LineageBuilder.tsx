import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../../app/paths';
import { Icon } from '../../../components/ui/Icon';
import { ArrowDown, ArrowUp, Check, Eye, GitFork, Pencil, RefreshCw, Search, Trash2, X, ZoomIn, ZoomOut } from '../../../components/ui/icons';
import { useI18n } from '../../../i18n/context';
import { azFold } from '../../../lib/azNormalize';
import { useMediaQuery } from '../../../lib/useMediaQuery';
import { kinOf, STEPS, whole } from '../../ashiqs/lineage';
import { LineageField } from '../../ashiqs/LineageField';
import { LineageTree } from '../../ashiqs/LineageTree';
import { LineageMap, LineageRows, ROW } from '../../ashiqs/LineageView';
import { cms, type Principal } from '../api';
import { errorText } from '../errors';
import { personName, when } from '../hello';
import { canEdit, canPublish } from '../model';
import { QueryError } from '../QueryError';
import { useToast } from '../toastContext';
import { LinkEditor } from './LinkEditor';
import { changesOf, drawing, emptyForm, formOf, type BuilderDoc, type BuilderEdge, type BuilderLink, type LinkForm, type LinkType } from './model';
import './lineage.css';

const KEY = ['cms', 'lineage'];

interface Drag {
  slug: string;
  /** From the list beside, not from the field. */
  list: boolean;
  x: number;
  y: number;
  moved: boolean;
  over: string | null;
}

/** «Şəcərə»: the lineage as the site draws it, with the drafts of the
 * editors over it (EM 24.12). Everything the mouse does by dragging, the
 * buttons beside do as well. */
export function LineageBuilder({ user, tabs }: { user: Principal; tabs: ReactNode }) {
  const { t } = useI18n();
  const q = useQuery({ queryKey: KEY, queryFn: () => cms<BuilderDoc>('GET', '/cms/lineage') });
  return (
    <>
      {tabs}
      {q.data ? <Builder d={q.data} user={user} /> : q.error ? <QueryError error={q.error} /> : <p role="status">{t('page.loading')}</p>}
    </>
  );
}

function Builder({ d, user }: { d: BuilderDoc; user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const editable = canEdit(user.role, 'ashiq');
  const [selected, setSelected] = useState('');
  const [form, setForm] = useState<LinkForm | null>(null);
  const [preview, setPreview] = useState(false);
  const [words, setWords] = useState('');
  const [step, setStep] = useState(2);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [sure, setSure] = useState(false);
  const live = useRef<Drag | null>(null);
  const waiting = useRef<(() => void)[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const zoom = STEPS[step] ?? 1;

  const by = useMemo(() => new Map(d.ashiqs.map((a) => [a.id, a])), [d]);
  const bySlug = useMemo(() => new Map(d.ashiqs.map((a) => [a.slug, a])), [d]);
  const data = useMemo(() => drawing(d), [d]);
  const kin = useMemo(() => kinOf(data), [data]);
  const laid = useMemo(() => whole(kin, t('lineage.modern'), data.pins), [kin, data, t]);
  const name = (id: string) => by.get(id)?.displayName ?? d.sources[id] ?? id;
  const changes = changesOf(d);
  const alone = new Set(d.warnings.filter((w) => w.kind === 'alone').flatMap((w) => w.ashiqs));
  const warnings = d.warnings.filter((w) => w.kind !== 'alone');
  const bad = warnings.filter((w) => w.bad);

  const current = useRef(form);
  useEffect(() => { current.current = form; });
  // Nothing moves under a drag: an answer that comes meanwhile is shown after
  // it. A form that closes makes the page shorter, and the tree would jump
  // away from the pointer.
  const still = () => new Promise<void>((ok) => { if (live.current) waiting.current.push(ok); else ok(); });
  const refresh = async () => {
    await still();
    await qc.invalidateQueries({ queryKey: KEY });
    await still();
  };
  // One after another: publishing waits for what is still being saved, and no
  // button has to go off (and lose a key press) in the meantime.
  const act = useMutation({
    scope: { id: 'lineage' },
    mutationFn: ({ method, path, body }: { method: 'POST' | 'PUT' | 'DELETE'; path: string; body?: object; done?: (r: unknown) => string }) => cms<unknown>(method, `/cms/lineage${path}`, body),
    onSuccess: async (r, v) => {
      await refresh();
      if (v.done) toast({ text: v.done(r) });
    },
    onError: (e) => { toast({ text: errorText(e, t), error: true }); },
  });
  const save = useMutation({
    scope: { id: 'lineage' },
    mutationFn: ({ f }: { f: LinkForm; of: LinkForm | null }) => cms('POST', '/cms/lineage/links', { id: f.id, type: f.type, from: f.from, to: f.to, sourceId: f.sourceId, page: f.page || null, status: f.status, note: f.note || null, years: f.years || null }),
    onSuccess: async (_r, { f, of }) => {
      await refresh();
      // A slow answer must not close the form that was opened meanwhile.
      if (current.current === of) {
        setForm(null);
        setSelected(by.get(f.to)?.slug ?? '');
      }
      toast({ text: t('cms.tree.saved') });
    },
  });
  const open = (f: LinkForm) => { save.reset(); setForm(f); };
  // The form is where the eye and the keyboard go next.
  const asked = form ? form.id + form.from + form.to + form.type : '';
  useEffect(() => {
    if (asked) root.current?.querySelector<HTMLElement>('.cms-tree-form select')?.focus();
  }, [asked]);

  const pin = (id: string, row: number | null) => {
    const rest = Object.fromEntries(Object.entries(d.pins).filter(([k]) => k !== id));
    act.mutate({ method: 'PUT', path: '/pins', body: { pins: row === null ? rest : { ...rest, [id]: Math.round(row * 100) / 100 } } });
  };

  const start = (e: ReactPointerEvent, slug: string, list: boolean) => {
    // A finger scrolls; it has the buttons of the card.
    if (!editable || e.button !== 0 || e.pointerType === 'touch') return;
    e.preventDefault(); // neither the field nor a selection of text moves
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });
    live.current = { slug, list, x: e.clientX, y: e.clientY, moved: false, over: null };
  };
  // The handlers live on the window for the whole time of a drag; what they
  // need of the last drawing comes through this.
  const drop = (g: Drag, e: PointerEvent) => {
    const me = bySlug.get(g.slug);
    const other = g.over ? bySlug.get(g.over) : undefined;
    if (!me) return;
    if (other) { open(emptyForm({ from: me.id, to: other.id })); return; }
    const field = root.current?.querySelector('.line-field');
    const pan = root.current?.querySelector('.line-pan')?.getBoundingClientRect();
    const inside = pan && e.clientX > pan.left && e.clientX < pan.right && e.clientY > pan.top && e.clientY < pan.bottom;
    if (!inside) return;
    if (g.list) open(emptyForm({ to: me.id }));
    else if (field) pin(me.id, (e.clientY - field.getBoundingClientRect().top) / zoom / ROW - 0.5 + laid.top);
  };
  const latest = useRef(drop);
  useEffect(() => { latest.current = drop; });
  useEffect(() => {
    const release = () => { waiting.current.splice(0).forEach((ok) => { ok(); }); };
    const move = (e: PointerEvent) => {
      const g = live.current;
      if (!g) return;
      const moved = g.moved || Math.hypot(e.clientX - g.x, e.clientY - g.y) > 6;
      if (!moved) return;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-slug]')?.dataset.slug ?? null;
      live.current = { ...g, moved, over: over === g.slug ? null : over };
      setDrag({ ...live.current, x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      const g = live.current;
      live.current = null;
      setDrag(null);
      if (g?.moved && e.type === 'pointerup') latest.current(g, e);
      release();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      release();
    };
  }, []);

  const wanted = azFold(words.trim());
  const people = d.ashiqs.filter((a) => (wanted ? azFold(a.displayName).includes(wanted) : alone.has(a.id)));
  const me = bySlug.get(selected);
  const edge = (e: BuilderEdge) => e.link;
  const says = (l: BuilderLink) => t(`cms.tree.says.${l.type}`).replace('{a}', name(l.from)).replace('{b}', name(l.to));
  const map = { laid, kin, selected, onSelect: setSelected, label: t('cms.nav.lineage') };

  if (preview) {
    return (
      <>
        <div className="cms-site-head">
          <div><p>{t('cms.tree.previewNote')}</p><h1 className="cms-title">{t('cms.tree.preview')}</h1></div>
          <button type="button" className="cms-btn" onClick={() => { setPreview(false); }}><Icon of={Pencil} side="before" />{t('cms.tree.back')}</button>
        </div>
        <LineageTree data={drawing(d, true)} />
      </>
    );
  }
  return (
    <div className="cms-tree" ref={root}>
      <div className="cms-site-head">
        <div><p>{t('cms.tree.lead')}</p><h1 className="cms-title">{t('cms.nav.lineage')}</h1></div>
        <div className="cms-head-actions">
          <button type="button" className="cms-btn" onClick={() => { setPreview(true); }}><Icon of={Eye} side="before" />{t('cms.tree.preview')}</button>
          {canPublish(user.role) && (
            <button type="button" className="cms-btn primary" disabled={bad.length > 0 || (changes.length === 0 && !d.pinsChanged)} onClick={() => { setSure(true); }}>
              <Icon of={Check} side="before" />{t('cms.tree.publish')}{changes.length > 0 && ` (${String(changes.length)})`}
            </button>
          )}
        </div>
        {editable && !canPublish(user.role) && <p className="muted">{t('cms.tree.confirms')}</p>}
        {bad.length > 0 && <p className="note pom" role="status">{t('cms.tree.stopped')}</p>}
        {sure && (
          <p className="note" role="alert">
            {t('cms.tree.sureToPublish').replace('{n}', String(changes.length))}{' '}
            <button type="button" className="cms-btn primary" autoFocus onClick={() => { setSure(false); act.mutate({ method: 'POST', path: '/publish', done: () => t('cms.tree.published') }); }}>{t('cms.tree.yes')}</button>{' '}
            <button type="button" className="cms-btn" onClick={() => { setSure(false); }}>{t('cms.cancel')}</button>
          </p>
        )}
      </div>

      <div className="cms-tree-grid">
        <section className="cms-side-card cms-tree-list" aria-labelledby="tree-people">
          <h2 id="tree-people">{t(wanted ? 'cms.tree.found' : 'cms.tree.alone')} <small>{people.length}</small></h2>
          <label className="cms-tree-search">
            <Icon of={Search} />
            <input type="search" aria-label={t('lineage.search')} placeholder={t('lineage.search')} value={words} onChange={(e) => { setWords(e.target.value); }} />
          </label>
          <ul>
            {people.slice(0, 60).map((a) => (
              <li key={a.id}>
                <button type="button" data-slug={a.slug} aria-pressed={selected === a.slug} onPointerDown={(e) => { start(e, a.slug, true); }} onClick={() => { setForm(null); setSelected(a.slug); }}>
                  {a.displayName}
                  <small>{[a.period, a.workflow !== 'published' && t('cms.tree.notPublished')].filter(Boolean).join(' · ')}</small>
                </button>
              </li>
            ))}
          </ul>
          {people.length > 60 && <p className="muted">{t('cms.tree.moreFound').replace('{n}', String(people.length - 60))}</p>}
          {editable && !narrow && <p className="muted">{t('cms.tree.dragHint')}</p>}
        </section>

        <div className="cms-tree-canvas">
          <div className="cms-head-actions">
            {!narrow && (
              <>
                <button type="button" className="cms-btn" aria-label={t('saz.farther')} title={t('saz.farther')} disabled={step === 0} onClick={() => { setStep(step - 1); }}><Icon of={ZoomOut} /></button>
                <button type="button" className="cms-btn" aria-label={t('saz.nearer')} title={t('saz.nearer')} disabled={step === STEPS.length - 1} onClick={() => { setStep(step + 1); }}><Icon of={ZoomIn} /></button>
              </>
            )}
            {editable && (
              <>
                <button type="button" className="cms-btn" disabled={act.isPending || Object.keys(d.pins).length === 0} onClick={() => { act.mutate({ method: 'PUT', path: '/pins', body: { pins: {} }, done: () => t('cms.tree.straightened') }); }}><Icon of={GitFork} side="before" />{t('cms.tree.straighten')}</button>
                <button type="button" className="cms-btn" onClick={() => { open(emptyForm()); }}>+ {t('cms.tree.add')}</button>
              </>
            )}
          </div>
          {laid.nodes.length === 0 ? <p className="note">{t('cms.tree.empty')}</p> : narrow ? <LineageRows {...map} /> : (
            <LineageField cols={laid.cols.length} zoom={zoom} label={t('lineage.map')}>
              <LineageMap
                {...map}
                onSelect={(s) => { setForm(null); setSelected(s); }}
                onDown={(e, s) => { start(e, s, false); }}
                onLink={(e) => { const l = edge(e); if (l && editable && l.state !== 'removed') open(formOf(l, d.sources)); }}
                tone={(e) => edge(e)?.state ?? ''}
                target={drag?.over}
                pinned={(s) => bySlug.get(s) !== undefined && d.pins[bySlug.get(s)?.id ?? ''] !== undefined}
              />
            </LineageField>
          )}
          <p className="cms-tree-legend"><span className="new">{t('cms.tree.state.new')}</span><span className="changed">{t('cms.tree.state.changed')}</span><span className="removed">{t('cms.tree.state.removed')}</span></p>
        </div>

        <div className="cms-tree-side">
          {form ? (
            <LinkEditor key={asked} start={form} name={name} busy={save.isPending} error={save.error ? errorText(save.error, t) : ''} onSave={(f) => { save.mutate({ f, of: form }); }} onClose={() => { setForm(null); }} />
          ) : me ? (
            <section className="cms-side-card" aria-label={me.displayName}>
              <h2>{me.displayName}</h2>
              <p className="muted">{[me.birthYear && me.deathYear ? `${String(me.birthYear)}–${String(me.deathYear)}` : me.period, me.place, me.workflow !== 'published' && t('cms.tree.notPublished')].filter(Boolean).join(' · ')}</p>
              <ul className="cms-tree-links">
                {d.links.filter((l) => l.from === me.id || l.to === me.id).map((l) => (
                  <li key={l.id}>
                    <span>{says(l)}{l.state !== 'live' && <em className={l.state}>{t(`cms.tree.state.${l.state}`)}</em>}</span>
                    {editable && l.state !== 'removed' && <button type="button" className="cms-btn plain" aria-label={`${t('cms.tree.edit')}: ${says(l)}`} onClick={() => { open(formOf(l, d.sources)); }}><Icon of={Pencil} /></button>}
                    {editable && <button type="button" className="cms-btn plain" aria-label={`${t(l.state === 'live' ? 'cms.tree.remove' : 'cms.tree.undo')}: ${says(l)}`} onClick={() => { act.mutate({ method: 'DELETE', path: `/links/${encodeURIComponent(l.id)}` }); }}><Icon of={l.state === 'live' ? Trash2 : X} /></button>}
                  </li>
                ))}
              </ul>
              {editable && (
                <div className="cms-head-actions">
                  <button type="button" className="cms-btn" onClick={() => { open(emptyForm({ from: me.id })); }}>+ {t('cms.tree.addPupil')}</button>
                  <button type="button" className="cms-btn" onClick={() => { open(emptyForm({ to: me.id })); }}>+ {t('cms.tree.addMaster')}</button>
                  {(['family_of', 'peer_of'] as LinkType[]).map((x) => <button key={x} type="button" className="cms-btn" onClick={() => { open(emptyForm({ from: me.id, type: x })); }}>+ {t(`cms.tree.type.${x}`)}</button>)}
                </div>
              )}
              {editable && laid.nodes.some((n) => n.ashiq.slug === me.slug) && (() => {
                const row = (laid.nodes.find((n) => n.ashiq.slug === me.slug)?.row ?? 0) + laid.top;
                const fixed = d.pins[me.id] !== undefined;
                return (
                  <div className="cms-head-actions" role="group" aria-label={t('cms.tree.place')}>
                    <button type="button" className={`cms-btn${fixed ? ' on' : ''}`} aria-pressed={fixed} onClick={() => { pin(me.id, fixed ? null : row); }}>{t('cms.tree.pin')}</button>
                    <button type="button" className="cms-btn" aria-label={t('cms.tree.up')} title={t('cms.tree.up')} onClick={() => { pin(me.id, row - 1); }}><Icon of={ArrowUp} /></button>
                    <button type="button" className="cms-btn" aria-label={t('cms.tree.down')} title={t('cms.tree.down')} onClick={() => { pin(me.id, row + 1); }}><Icon of={ArrowDown} /></button>
                  </div>
                );
              })()}
              <Link to={`${paths.cms()}/material/ashiq/${encodeURIComponent(me.id)}`}>{t('cms.tree.record')}</Link>
            </section>
          ) : <p className="cms-side-card muted">{t('cms.tree.choose')}</p>}
        </div>
      </div>

      <div className="cms-tree-more">
        <section className="cms-side-card" aria-labelledby="tree-found">
          <div className="cms-side-head">
            <h2 id="tree-found">{t('cms.tree.suggestions')} <small>{d.suggestions.length}</small></h2>
            {editable && <button type="button" className="cms-btn" disabled={act.isPending} onClick={() => { act.mutate({ method: 'POST', path: '/scan', done: (r) => t('cms.tree.scanned').replace('{n}', String((r as { found: number }).found)) }); }}><Icon of={RefreshCw} side="before" />{t('cms.tree.scan')}</button>}
          </div>
          <p className="muted">{t('cms.tree.suggestionsNote')}</p>
          <ul className="cms-tree-links">
            {d.suggestions.map((l) => (
              <li key={l.id}>
                <span><b>{says(l)}</b><q>{l.snippet}</q><small>{l.sourceId ? name(l.sourceId) : t('cms.side.noSource')}</small></span>
                {editable && (
                  <span className="cms-head-actions">
                    <button type="button" className="cms-btn" onClick={() => { open(formOf(l, d.sources)); }}>{t('cms.tree.look')}</button>
                    <button type="button" className="cms-btn" aria-label={`${t('cms.tree.reject')}: ${says(l)}`} onClick={() => { act.mutate({ method: 'DELETE', path: `/links/${encodeURIComponent(l.id)}` }); }}>{t('cms.tree.reject')}</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className="cms-side-card" aria-labelledby="tree-warn">
          <h2 id="tree-warn">{t('cms.tree.warnings')} <small>{warnings.length}</small></h2>
          <ul className="cms-tree-links">
            {warnings.map((w, i) => (
              <li key={i} className={w.bad ? 'bad' : undefined}>
                <button type="button" onClick={() => { setForm(null); setSelected(by.get(w.ashiqs.at(-1) ?? '')?.slug ?? ''); }}>
                  <b>{t(`cms.tree.warn.${w.kind as Exclude<typeof w.kind, 'alone'>}`)}</b>
                  <small>{w.ashiqs.map(name).join(' — ')}{w.kind === 'cycle' && ` — ${name(w.ashiqs[0] ?? '')}`}</small>
                </button>
              </li>
            ))}
          </ul>
          {warnings.length === 0 && <p className="muted">{t('cms.tree.clean')}</p>}
        </section>
        <section className="cms-side-card" aria-labelledby="tree-was">
          <h2 id="tree-was">{t('cms.tree.versions')} <small>{d.versions.length}</small></h2>
          <ul className="cms-tree-links">
            {d.versions.map((v, i) => (
              <li key={v.n}>
                <span>{t('cms.tree.version').replace('{n}', String(v.n))} · {t('cms.tree.links').replace('{n}', String(v.links))}<small>{personName(v.actorEmail)} · {when(v.at)}</small></span>
                {canPublish(user.role) && (i > 0 || changes.length > 0) && <button type="button" className="cms-btn" aria-label={`${t('cms.tree.restore')}: ${t('cms.tree.version').replace('{n}', String(v.n))}`} onClick={() => { act.mutate({ method: 'POST', path: `/versions/${String(v.n)}/restore`, done: () => t('cms.tree.restored') }); }}>{t('cms.tree.restore')}</button>}
              </li>
            ))}
          </ul>
          {d.versions.length === 0 && <p className="muted">{t('cms.tree.noVersions')}</p>}
        </section>
      </div>
      {drag && (
        <div className="cms-tree-ghost" aria-hidden="true" style={{ left: drag.x + 14, top: drag.y + 10 }}>
          {bySlug.get(drag.slug)?.displayName}{drag.over && <small>{t('cms.tree.says.teacher_of').replace('{a}', bySlug.get(drag.slug)?.displayName ?? '').replace('{b}', bySlug.get(drag.over)?.displayName ?? '')}</small>}
        </div>
      )}
    </div>
  );
}
