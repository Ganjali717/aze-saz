import { SeoPanel } from './SeoPanel';
import { Versions } from './Versions';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { useActionLabel, useFieldLabel, useLabel } from './msg';
import { useMeta, type Option } from '../../api/meta';
import { cms, cmsKeys, type AuditEntry, type Editorial, type ItemDoc, type ItemTeam, type ItemSummary, type Principal, type Relation, type Workflow } from './api';
import { Checklist } from './Checklist';
import { EditorHead } from './EditorHead';
import { EnumField, Field } from './fields';
import { lines } from './lines';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { LONG_FIELDS, READONLY_FIELDS, ENUM_FIELDS, UNKNOWN_FIELDS, RICH_FIELDS, RELATION_TYPES, canEdit, newFields, type Kind } from './model';
import { DiffView } from './AuditPage';
import { MediaFilePanel } from './MediaFilePanel';
import { YouTubeSource } from './YouTubeSource';
import { when } from './hello';
import { errorText } from './errors';
import { useToast } from './toastContext';
import type { RichNode } from '../../api/types';
import { useDraft } from './useDraft';
import { Here, TeamPanel } from './TeamPanel';
import { PlanPanel } from './PlanPanel';
import { AssigneePick } from './AssigneePick';
import { ClashPanel } from './SaveState';
import { useMove } from './useMove';

const RichEditor = lazy(() => import('./rich/RichEditor'));
const LivePreview = lazy(() => import('./LivePreview'));

// The field that names an item: the big heading of the editor.
const NAME_FIELDS = ['displayName', 'title', 'name', 'term'];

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

  // Comments, the plan and who else is here: asked again while the item is open.
  const team = useQuery({
    queryKey: cmsKeys.team(doc.kind, doc.id),
    queryFn: () => cms<ItemTeam>('GET', `/cms/items/${doc.kind}/${encodeURIComponent(doc.id)}/team`),
    enabled: !create,
    refetchInterval: 20_000,
  });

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

  const hasPage = !['source', 'glossary', 'notation'].includes(doc.kind);
  const wide = useMediaQuery('(min-width: 1100px)');
  const [chosen, setPreviewOn] = useState<boolean | null>(null);
  const previewOn = hasPage && !create && (chosen ?? wide);
  const richField = RICH_FIELDS[doc.kind as Kind];
  const enumField = ENUM_FIELDS[doc.kind as Kind];
  const enumOptions: Option[] = enumField?.meta
    ? (meta.data?.[enumField.meta] ?? [])
    : (enumField?.values ?? []).map((v) => ({ value: v.value, label: lbl(v.key, v.value) }));

  // A value that came from the server is drawn in a new input.
  const at = (k: string) => `${k}:${String(state.epochs[`fields.${k}`] ?? 0)}`;
  const nameField = NAME_FIELDS.find((k) => k in doc.fields) ?? 'title';
  const keys = Object.keys(doc.fields).filter((k) => !READONLY_FIELDS.has(k) && !['youtube', 'rich', nameField].includes(k));
  // The text first, as on the page; short facts in two columns under it.
  const text = keys.filter((k) => k === richField || LONG_FIELDS.has(k) || k === 'text');
  const facts = keys.filter((k) => !text.includes(k));
  const title = typeof fields[nameField] === 'string' ? fields[nameField] : '';

  const input = (k: string) => (
    <div key={at(k)} data-field={k}>
      {k === enumField?.field ? (
        <EnumField name={k} value={fields[k]} options={enumOptions} onChange={(v) => { setField(k, v); }} />
      ) : k === richField ? (
        <Suspense key={at('rich')} fallback={<p role="status">{t('page.loading')}</p>}>
          <RichEditor
            label={fieldLabel(k)}
            doc={(fields.rich as Record<string, RichNode> | undefined)?.[k]}
            plain={typeof fields[k] === 'string' ? fields[k] : ''}
            disabled={!editable}
            onChange={(rich, plain) => { store.edit((d) => ({ ...d, fields: { ...d.fields, [k]: plain || null, rich: { [k]: rich } } })); }}
          />
        </Suspense>
      ) : UNKNOWN_FIELDS[doc.kind as Kind]?.includes(k) ? (
        <div className="cms-dated">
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
        <Field name={k} value={fields[k]} onChange={(v) => { setField(k, v); }} />
      )}
    </div>
  );
  const problem = failed || (state.error && !state.error.auto ? errorText(state.error.err, t) : '');
  const mayDelete = (user.role === 'super_admin' || user.role === 'science_editor') && (doc.workflow === 'draft' || doc.workflow === 'archived');

  return (
    <form
      className="cms-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void run(save);
      }}
    >
      <h1 className="sr-only">{create ? t('cms.newItem') : titleOf(fields, doc.id)}</h1>
      <EditorHead
        doc={doc}
        title={titleOf(fields, doc.id)}
        state={state}
        create={create}
        editable={editable}
        busy={busy}
        mayDelete={mayDelete}
        previewOn={previewOn}
        onPreview={hasPage && !create ? () => { setPreviewOn(!previewOn); } : undefined}
        onMove={(to) => void move(to)}
        onDelete={remove}
      />
      {problem && (
        <p className="note pom" role="alert">
          {problem}
        </p>
      )}
      {state.clash && <ClashPanel clash={state.clash} mine={state.draft} user={user} onSettle={(w) => void store.settle(w)} />}
      <Here emails={team.data?.here ?? []} />
      {!create && doc.workflow === 'approved' && doc.nextStates?.includes('published') && <PlanPanel kind={doc.kind} id={doc.id} plan={team.data?.plan ?? null} />}
      {!editable && <p className="note">{t('cms.readOnly')}</p>}
      <div className={previewOn ? 'cms-desk with-preview' : 'cms-desk'}>
        <div className="cms-sheet-body form">
          {!create && doc.readiness && <Checklist readiness={doc.readiness} />}
          <fieldset disabled={!editable}>
            <legend className="sr-only">{t('cms.fields')}</legend>
            <label className="cms-name" data-field={nameField} key={at(nameField)}>
              <span>{fieldLabel(nameField)}</span>
              <textarea
                rows={1}
                aria-label={fieldLabel(nameField)}
                value={title}
                placeholder={fieldLabel(nameField)}
                onChange={(e) => { setField(nameField, e.target.value.replace(/\n/g, ' ')); }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
              />
            </label>
            {text.map(input)}
            <div className="cms-facts">{facts.map(input)}</div>
            {doc.kind === 'media' && <YouTubeSource value={fields.youtube} rights={ed.rights} kind={fields.kind} onChange={(v) => { setField('youtube', v); }} />}
          </fieldset>
          {!create && doc.kind === 'media' && <div data-field="file"><MediaFilePanel id={doc.id} user={user} /></div>}
          {!create && (
            <fieldset disabled={!editable} className="cms-rels" data-field="ashiqId">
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
          <details className="cms-more" open data-field="editorial">
            <summary>{t('cms.editorial')}</summary>
            <div className="form">
            {!create && <AssigneePick kind={doc.kind} id={doc.id} value={doc.work?.assignee ?? null} disabled={!editable} />}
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
            <label data-field="rights">
              {t('cms.rights')}
              <select className="sel" value={ed.rights} disabled={!editable} onChange={(e) => { setEd({ ...ed, rights: e.target.value }); }}>
                {(meta.data?.rights ?? []).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label data-field="sources">
              {t('cms.sourceIds')}
              <textarea rows={3} value={ed.sourceIds.join('\n')} disabled={!editable} onChange={(e) => { setEd({ ...ed, sourceIds: lines(e.target.value) }); }} />
            </label>
            <label>
              {t('cms.editorNote')}
              <textarea rows={8} value={ed.editorNote ?? ''} disabled={!editable} onChange={(e) => { setEd({ ...ed, editorNote: e.target.value || null }); }} />
            </label>
            {ed.isSample && <p className="note">{t('cms.sample')}</p>}
            </div>
          </details>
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
          {!create && team.data && <TeamPanel kind={doc.kind} id={doc.id} user={user} team={team.data} />}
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
        </div>
        {previewOn && (
          <Suspense fallback={null}>
            <LivePreview doc={doc} fields={fields} />
          </Suspense>
        )}
      </div>
    </form>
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
