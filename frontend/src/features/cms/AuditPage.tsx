import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { QueryError } from './QueryError';
import { useActionLabel, usePartLabel } from './msg';
import { wordDiff } from './wordDiff';
import { cms, type AuditEntry, type Principal } from './api';
import { when } from './hello';

// «Audit tarixçəsi»: append-only journal, newest first, with diffs.
export function AuditPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const act = useActionLabel();
  const allowed = user.role === 'super_admin' || user.role === 'science_editor';
  const q = useInfiniteQuery({
    queryKey: ['cms', 'audit', 'all'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => cms<{ items: AuditEntry[] }>('GET', `/cms/audit${pageParam ? `?before=${String(pageParam)}` : ''}`),
    getNextPageParam: (last) => (last.items.length === 100 ? last.items[last.items.length - 1]?.id : undefined),
    enabled: allowed,
  });
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'audit.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="panel">
      <QueryError error={q.error} />
      <div className="cms-bar">
        <span />
        <button type="button" className="btn light sm" onClick={exportJSON} disabled={items.length === 0}>
          {t('cms.export')}
        </button>
      </div>
      <div className="audit audit--page">
        {items.map((e) => (
          <details key={e.id}>
            <summary>
              <time dateTime={e.at}>{when(e.at)}</time> · <b>{e.actor || <span className="nil">—</span>}</b> · {act(e.action)}
              {/* Plain text here: a link inside <summary> is nested
                  interactive content (audit A-003); it is in the body. */}
              {e.entityId ? (
                ` · ${e.entityId}`
              ) : null}
            </summary>
            {e.entityKind && e.entityId && e.entityKind !== 'user' && e.entityKind !== 'submission' && e.entityKind !== 'featured' && (
              <p>
                <Link to={`${paths.cms()}/material/${e.entityKind}/${encodeURIComponent(e.entityId)}`}>{e.entityId}</Link>
              </p>
            )}
            <DiffView diff={e.diff} />
          </details>
        ))}
        {q.isSuccess && items.length === 0 && <p className="muted">{t('cms.noHistory')}</p>}
      </div>
      {q.hasNextPage && (
        <button type="button" className="btn light sm" onClick={() => void q.fetchNextPage()}>
          {t('cms.more')}
        </button>
      )}
    </div>
  );
}

function show(v: unknown) {
  if (v === null || v === undefined) return '—';
  return typeof v === 'string' ? v : JSON.stringify(v);
}

// Was / became per field. Values are shown as text, never as HTML.
export function DiffView({ diff }: { diff?: Record<string, unknown> }) {
  const { t } = useI18n();
  const partLabel = usePartLabel();
  if (!diff || Object.keys(diff).length === 0) return null;
  return (
    <table className="t diff">
      <thead>
        <tr>
          <th scope="col">{t('cms.diff.field')}</th>
          <th scope="col">{t('cms.diff.was')}</th>
          <th scope="col">{t('cms.diff.now')}</th>
        </tr>
      </thead>
      <tbody>
        {Object.entries(diff).map(([k, v]) => {
          const pair = Array.isArray(v) && v.length === 2 ? v : [undefined, v];
          return (
            <tr key={k}>
              <th scope="row">{partLabel(k.includes('.') || k === 'relations' ? k : `fields.${k}`)}</th>
              {typeof pair[0] === 'string' && typeof pair[1] === 'string' ? (
                <td colSpan={2} className="words">
                  {wordDiff(pair[0], pair[1]).map((p, i) =>
                    p.kind === 'same' ? p.text : p.kind === 'old' ? <del key={i}>{p.text}</del> : <ins key={i}>{p.text}</ins>,
                  )}
                </td>
              ) : k === 'rich' ? (
                <td colSpan={2}>{t('cms.diff.format')}</td>
              ) : (
                <>
                  <td>{show(pair[0])}</td>
                  <td>{show(pair[1])}</td>
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
