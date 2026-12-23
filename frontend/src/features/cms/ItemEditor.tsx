import { SeoPanel } from './SeoPanel';
import { Versions } from './Versions';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { useActionLabel, useFieldLabel, useLabel } from './msg';
import { useMeta, type Option } from '../../api/meta';
import { cms, cmsKeys, type AuditEntry, type Editorial, type ItemDoc, type ItemSummary, type Principal, type Relation, type Workflow } from './api';
import { Flow } from './Flow';
import { LONG_FIELDS, READONLY_FIELDS, ENUM_FIELDS, UNKNOWN_FIELDS, RICH_FIELDS, RELATION_TYPES, canEdit, newFields, type Kind } from './model';
import { DiffView } from './AuditPage';
import { MediaFilePanel } from './MediaFilePanel';
import { YouTubeSource } from './YouTubeSource';
import { when } from './hello';
import { errorText } from './errors';
import { useToast } from './toastContext';
import type { RichNode } from '../../api/types';
import { useDraft } from './useDraft';
import { ClashPanel, SaveStatus } from './SaveState';
import { useMove } from './useMove';

const RichEditor = lazy(() => import('./rich/RichEditor'));

// Editor of one item: typed fields, the editorial envelope (sourceStatus,
// rights, editor note with the imported research notes), relations and
// workflow moves. A new item starts from the empty form of its kind.
export function ItemEditor({ user, create = false }: { user: Principal; create?: boolean }) {
  const { t } = useI18n();
  const { kind = '', id = '' } = useParams();
  const doc = useQuery({
    queryKey: create ? ['cms', 'template', kind] : cmsKeys.item(kind, id),
    queryFn: async (): Promise<ItemDoc> => {
      if (!create) return cms<ItemDoc>('GET', `/cms/items/${kind}/${encodeURIComponent(id)}`);
      return {
        kind,
        id: '',
        workflow: 'draft',
        updatedAt: '',
        fields: newFields(kind),
        relations: [],
        nextStates: [],
        editorial: { sourceStatus: 'checking', rights: 'unknown', editorNote: null, sourceIds: [], isSample: false },
      };
    },
    staleTime: 0,
    // Always the current state: a cached one could be minutes old.
    gcTime: 0,
  });
  if (doc.isPending) return <p role="status">{t('page.loading')}</p>;
  if (doc.isError) return <p className="note pom" role="alert">{errorText(doc.error, t)}</p>;
  return <Form key={`${kind}/${id}`} doc={doc.data} user={user} create={create} />;
}

function Form({ doc, user, create }: { doc: ItemDoc; user: Principal; create: boolean }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const fieldLabel = useFieldLabel();
  const meta = useMeta();
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const editable = canEdit(user.role, doc.kind);
  const { store, state, save } = useDraft(doc, user, create);
  const { fields, editorial: ed, seo, relations: rels } = state.draft;
  const { dirty } = state;
  const incoming = doc.relations.filter((r) => !(r.from.kind === doc.kind && r.from.id === doc.id));

  const setEd = (e: Editorial) => { store.edit((d) => ({ ...d, editorial: e })); };
  const setRels = (r: Relation[]) => { store.edit((d) => ({ ...d, relations: r })); };
  const setField = (k: string, v: unknown) => {
    store.edit((d) => ({
      ...d,
      fields: { ...d.fields, [k]: v },
      // A real value takes the «naməlum» mark away.
      editorial: v !== null && v !== '' && d.editorial.unknown?.includes(k) ? { ...d.editorial, unknown: d.editorial.unknown.filter((x) => x !== k) } : d.editorial,
    }));
  };
  const setUnknown = (k: string, on: boolean) => {
    store.edit((d) => ({
      ...d,
      fields: on ? { ...d.fields, [k]: null } : d.fields,
      editorial: { ...d.editorial, unknown: [...(d.editorial.unknown ?? []).filter((x) => x !== k), ...(on ? [k] : [])] },
    }));
  };

  // One action at a time (audit A-004): a double click sent it twice.
  const busyRef = useRef(false);
  const [acting, setActing] = useState(false);
  const [failed, setFailed] = useState('');
  const busy = acting || (state.status === 'saving' && create);
  const run = async (fn: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setActing(true);
    setFailed('');
    try {
      await fn();
    } catch (e) {
      setFailed(errorText(e, t));
    } finally {
      busyRef.current = false;
      setActing(false);
    }
  };

  const moveItem = useMove();
  const move = (to: Workflow) =>
    run(async () => {
      // The stage moves with what is on the screen, never without it.
      if (!(await store.save())) return;
      toast(await moveItem(doc.kind, doc.id, titleOf(fields, doc.id), doc.workflow, to));
    });

  const remove = () => {
    if (!window.confirm(t('cms.confirmDelete'))) return;
    void run(async () => {
      await cms('DELETE', `/cms/items/${doc.kind}/${encodeURIComponent(doc.id)}`);
      store.drop();
      toast({
        text: t('cms.deletedItem').replace('{title}', titleOf(fields, doc.id)),
        undo: async () => {
          await cms('POST', `/cms/trash/${doc.kind}/${encodeURIComponent(doc.id)}/restore`);
          await qc.invalidateQueries({ queryKey: ['cms'] });
          return `${t('cms.trash.restored')} ${titleOf(fields, doc.id)}`;
        },
      });
      void navigate(`${paths.cms()}/material`);
    });
  };

  const richField = RICH_FIELDS[doc.kind as Kind];
  const enumField = ENUM_FIELDS[doc.kind as Kind];
  const enumOptions: Option[] = enumField?.meta
    ? (meta.data?.[enumField.meta] ?? [])
    : (enumField?.values ?? []).map((v) => ({ value: v.value, label: lbl(v.key, v.value) }));

  // A value that came from the server is drawn in a new input.
  const at = (k: string) => `${k}:${String(state.epochs[`fields.${k}`] ?? 0)}`;
  const keys = useMemo(() => Object.keys(doc.fields).filter((k) => !READONLY_FIELDS.has(k) && k !== 'youtube' && k !== 'rich'), [doc.fields]);

  return (
    <div className="cms-editor">
      <p className="crumbs">
        <Link to={`${paths.cms()}/material`}>{t('cms.nav.material')}</Link> / {lbl(`cms.kind.${doc.kind}`, doc.kind)}
      </p>
      <div className="cms-editor-head">
        <h2>{create ? t('cms.newItem') : titleOf(fields, doc.id)}</h2>
        {!create && editable && <SaveStatus state={state} published={doc.workflow === 'published'} />}
        {!create && <Flow state={doc.workflow} />}
      </div>
      {state.clash && <ClashPanel clash={state.clash} mine={state.draft} user={user} onSettle={(w) => void store.settle(w)} />}
      {!editable && <p className="note">{t('cms.readOnly')}</p>}
      <div className="cg">
        <form
          className="form panel"
          onSubmit={(e) => {
            e.preventDefault();
            void run(save);
          }}
        >
          <fieldset disabled={!editable}>
            <legend className="sr-only">{t('cms.fields')}</legend>
            {keys.map((k) =>
              k === enumField?.field ? (
                <EnumField key={at(k)} name={k} value={fields[k]} options={enumOptions} onChange={(v) => { setField(k, v); }} />
              ) : k === richField ? (
                <Suspense key={`${at(k)}/${at('rich')}`} fallback={<p role="status">{t('page.loading')}</p>}>
                  <RichEditor
                    label={fieldLabel(k)}
                    doc={(fields.rich as Record<string, RichNode> | undefined)?.[k]}
                    plain={typeof fields[k] === 'string' ? fields[k] : ''}
                    disabled={!editable}
                    onChange={(doc, plain) => { store.edit((d) => ({ ...d, fields: { ...d.fields, [k]: plain || null, rich: { [k]: doc } } })); }}
                  />
                </Suspense>
              ) : UNKNOWN_FIELDS[doc.kind as Kind]?.includes(k) ? (
                <div className="cms-dated" key={at(k)}>
                  <Field name={k} value={fields[k]} onChange={(v) => { setField(k, v); }} />
                  <label className="chk">
                    <input
                      type="checkbox"
                      aria-label={`${fieldLabel(k)}: ${t('cms.unknown')}`}
                      checked={ed.unknown?.includes(k) ?? false}
                      onChange={(e) => { setUnknown(k, e.target.checked); }}
                    />{' '}
                    {t('cms.unknown')}
                  </label>
                </div>
              ) : (
                <Field key={at(k)} name={k} value={fields[k]} onChange={(v) => { setField(k, v); }} />
              ),
            )}
            {doc.kind === 'media' && <YouTubeSource value={fields.youtube} rights={ed.rights} kind={fields.kind} onChange={(v) => { setField('youtube', v); }} />}
          </fieldset>
          {!create && (
            <fieldset disabled={!editable} className="cms-rels">
              <legend>{t('cms.relations')}</legend>
              {rels.map((r, i) => (
                <div className="cms-rel" key={i}>
                  <select className="sel" aria-label={t('cms.rel.type')} value={r.type} onChange={(e) => { setRels(rels.map((x, j) => (j === i ? { ...x, type: e.target.value } : x))); }}>
                    {RELATION_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {lbl(`cms.relt.${rt}`, rt)}
                      </option>
                    ))}
                  </select>
                  <input aria-label={t('cms.rel.toKind')} value={r.to.kind} onChange={(e) => { setRels(rels.map((x, j) => (j === i ? { ...x, to: { ...x.to, kind: e.target.value } } : x))); }} />
                  <input aria-label={t('cms.rel.toId')} value={r.to.id} onChange={(e) => { setRels(rels.map((x, j) => (j === i ? { ...x, to: { ...x.to, id: e.target.value } } : x))); }} />
                  <button type="button" className="btn light sm" onClick={() => { setRels(rels.filter((_, j) => j !== i)); }}>
                    {t('cms.remove')}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn light sm"
                onClick={() => {
                  setRels([...rels, { id: '', type: RELATION_TYPES[0] ?? 'about', from: { kind: doc.kind, id: doc.id }, to: { kind: 'ashiq', id: '' }, sourceId: null, status: 'checking', note: null }]);
                }}
              >
                {t('cms.addRelation')}
              </button>
              <RelationSearch />
              {incoming.length > 0 && (
                <details>
                  <summary>{t('cms.incoming')} ({incoming.length})</summary>
                  <ul>
                    {incoming.map((r) => (
                      <li key={r.id}>
                        <Link to={`${paths.cms()}/material/${r.from.kind}/${encodeURIComponent(r.from.id)}`}>
                          {r.from.kind}/{r.from.id}
                        </Link>{' '}
                        — {lbl(`cms.relt.${r.type}`, r.type)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </fieldset>
          )}
          {(failed || (state.error && !state.error.auto)) && (
            <p className="note pom" role="alert">
              {failed || errorText(state.error?.err, t)}
            </p>
          )}
          {editable && (
            <div className="cms-actions">
              <button className="btn" disabled={busy}>
                {create ? t('cms.create') : t('cms.save')}
              </button>
            </div>
          )}
        </form>
        <aside>
          <div className="panel form">
            <h3>{t('cms.editorial')}</h3>
            <label>
              {t('cms.sourceStatus')}
              <select className="sel" value={ed.sourceStatus} disabled={!editable} onChange={(e) => { setEd({ ...ed, sourceStatus: e.target.value }); }}>
                {(meta.data?.sourceStatuses ?? []).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('cms.rights')}
              <select className="sel" value={ed.rights} disabled={!editable} onChange={(e) => { setEd({ ...ed, rights: e.target.value }); }}>
                {(meta.data?.rights ?? []).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('cms.sourceIds')}
              <textarea rows={3} value={ed.sourceIds.join('\n')} disabled={!editable} onChange={(e) => { setEd({ ...ed, sourceIds: lines(e.target.value) }); }} />
            </label>
            <label>
              {t('cms.editorNote')}
              <textarea rows={8} value={ed.editorNote ?? ''} disabled={!editable} onChange={(e) => { setEd({ ...ed, editorNote: e.target.value || null }); }} />
            </label>
            {ed.isSample && <p className="note">{t('cms.sample')}</p>}
          </div>
          <SeoPanel
            kind={doc.kind}
            slug={typeof fields.slug === 'string' ? fields.slug : ''}
            title={titleOf(fields, doc.id)}
            value={seo}
            disabled={!editable}
            onChange={(v) => {
              store.edit((d) => ({ ...d, seo: v }));
            }}
          />
          {!create && (
            <div className="panel">
              <h3>{t('cms.workflow')}</h3>
              <div className="cms-moves">
                {(doc.nextStates ?? []).map((to) => (
                  <button key={to} type="button" className="btn light sm" disabled={busy || state.clash !== null} onClick={() => void move(to)}>
                    → {t(`cms.wf.${to}`)}
                  </button>
                ))}
                {(doc.nextStates ?? []).length === 0 && <p className="muted">{t('cms.noMoves')}</p>}
              </div>
              {(user.role === 'super_admin' || user.role === 'science_editor') &&
                (doc.workflow === 'draft' || doc.workflow === 'archived') && (
                <button type="button" className="btn light sm cms-danger" onClick={remove}>
                  {t('cms.delete')}
                </button>
              )}
            </div>
          )}
          {!create && doc.kind === 'media' && <MediaFilePanel id={doc.id} user={user} />}
          {!create && (
            <Versions
              kind={doc.kind}
              id={doc.id}
              dirty={dirty}
              canRestore={editable}
              onRestore={(n) =>
                void run(async () => {
                  store.receive(await cms<ItemDoc>('POST', `/cms/items/${doc.kind}/${encodeURIComponent(doc.id)}/versions/${n}/restore`));
                  toast({ text: t('cms.versions.restored') });
                  await qc.invalidateQueries({ queryKey: ['cms'] });
                })
              }
            />
          )}
          {!create && <History kind={doc.kind} id={doc.id} user={user} />}
        </aside>
      </div>
    </div>
  );
}

function lines(s: string) {
  return s
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
}

function Field({ name, value, onChange }: { name: string; value: unknown; onChange: (v: unknown) => void }) {
  const { t } = useI18n();
  const label = useFieldLabel()(name);
  if (typeof value === 'boolean') {
    return (
      <label className="chk">
        <input type="checkbox" checked={value} onChange={(e) => { onChange(e.target.checked); }} /> {label}
      </label>
    );
  }
  if (typeof value === 'number' || (value === null && /(year|sec|order|num|lat|lon|map)/i.test(name))) {
    return (
      <label>
        {label}
        <input type="number" value={value === null ? '' : String(value)} onChange={(e) => { onChange(e.target.value === '' ? null : Number(e.target.value)); }} />
      </label>
    );
  }
  if (Array.isArray(value) && value.every((x) => typeof x === 'string')) {
    return (
      <label>
        {label} <small className="muted">{t('cms.onePerLine')}</small>
        <textarea rows={Math.min(8, Math.max(2, value.length + 1))} value={(value).join('\n')} onChange={(e) => { onChange(lines(e.target.value)); }} />
      </label>
    );
  }
  if (value !== null && typeof value === 'object') {
    return <JSONField name={name} value={value} onChange={onChange} />;
  }
  const text = typeof value === 'string' ? value : '';
  const long = LONG_FIELDS.has(name) || text.length > 90;
  return (
    <label>
      {label}
      {long ? (
        <textarea rows={6} value={text} onChange={(e) => { onChange(e.target.value === '' && value === null ? null : e.target.value); }} />
      ) : (
        <input value={text} onChange={(e) => { onChange(e.target.value === '' && value === null ? null : e.target.value); }} />
      )}
    </label>
  );
}

function EnumField({ name, value, options, onChange }: { name: string; value: unknown; options: Option[]; onChange: (v: string) => void }) {
  const label = useFieldLabel()(name);
  const v = typeof value === 'string' ? value : '';
  return (
    <label>
      {label}
      <select className="sel" required value={v} onChange={(e) => { onChange(e.target.value); }}>
        {v === '' && <option value="">—</option>}
        {/* The stored value stays visible until the lists are loaded. */}
        {v !== '' && !options.some((o) => o.value === v) && <option value={v}>{v}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function JSONField({ name, value, onChange }: { name: string; value: unknown; onChange: (v: unknown) => void }) {
  const { t } = useI18n();
  const label = useFieldLabel()(name);
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [bad, setBad] = useState(false);
  return (
    <label>
      {label} <small className="muted">JSON</small>
      <textarea
        rows={8}
        className={bad ? 'err' : undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(JSON.parse(e.target.value));
            setBad(false);
          } catch {
            setBad(true);
          }
        }}
      />
      {bad && <small className="muted">{t('cms.badJson')}</small>}
    </label>
  );
}

// Finds ids for the relation editor.
function RelationSearch() {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const res = useQuery({
    queryKey: cmsKeys.items({ q, rel: '1' }),
    queryFn: () => cms<{ items: ItemSummary[] }>('GET', `/cms/items?q=${encodeURIComponent(q)}&limit=10`),
    enabled: q.length >= 2,
  });
  return (
    <div className="cms-relsearch">
      <label>
        {t('cms.findId')}
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value.toLowerCase()); }} />
      </label>
      {res.data && (
        <ul>
          {res.data.items.map((it) => (
            <li key={it.kind + it.id}>
              <code>{it.kind}</code> <code>{it.id}</code> — {it.title}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function History({ kind, id, user }: { kind: string; id: string; user: Principal }) {
  const { t } = useI18n();
  const act = useActionLabel();
  const allowed = user.role === 'super_admin' || user.role === 'science_editor';
  const q = useQuery({
    queryKey: cmsKeys.audit(kind, id),
    queryFn: () => cms<{ items: AuditEntry[] }>('GET', `/cms/audit?kind=${kind}&id=${encodeURIComponent(id)}`),
    enabled: allowed,
  });
  if (!allowed) return null;
  return (
    <div className="panel">
      <h3>{t('cms.nav.audit')}</h3>
      <div className="audit">
        {(q.data?.items ?? []).map((e) => (
          <details key={e.id}>
            <summary>
              {when(e.at)} · {e.actor} · {act(e.action)}
            </summary>
            <DiffView diff={e.diff} />
          </details>
        ))}
        {q.data?.items.length === 0 && <p className="muted">{t('cms.noHistory')}</p>}
      </div>
    </div>
  );
}

function titleOf(f: Record<string, unknown>, fallback: string): string {
  for (const k of ['displayName', 'title', 'name', 'term']) {
    const v = f[k];
    if (typeof v === 'string' && v) return v;
  }
  return fallback;
}
