import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type ItemDoc } from './api';
import { DiffView } from './AuditPage';
import { useLabel } from './msg';

export interface Version {
  n: number;
  action: string;
  actorEmail: string;
  savedAt: string;
  doc?: ItemDoc;
}

interface VersionDiff {
  version: Version;
  diff: Record<string, unknown>;
}

// Audit-style label of a version: "workflow:in_edit" → «Status dəyişdi → …».
function useVersionLabel() {
  const lbl = useLabel();
  return (action: string) => {
    const [base = action, arg] = action.split(':');
    if (base === 'workflow' && arg) return `${lbl('cms.action.workflow', base)} → ${lbl(`cms.wf.${arg}`, arg)}`;
    if (base === 'version_restored' && arg) return `${lbl('cms.action.version_restored', base)} (№${arg})`;
    return lbl(`cms.action.${base}`, base);
  };
}

// Versions of an item: every saved state, its difference to the current
// one, and restoring it (fields and editorial only; workflow stays).
export function Versions({
  kind,
  id,
  canRestore,
  dirty,
  onRestore,
}: {
  kind: string;
  id: string;
  canRestore: boolean;
  dirty: boolean;
  onRestore: (n: number) => void;
}) {
  const { t } = useI18n();
  const label = useVersionLabel();
  const [open, setOpen] = useState<number | null>(null);
  const list = useQuery({
    queryKey: cmsKeys.versions(kind, id),
    queryFn: () => cms<{ items: Version[] }>('GET', `/cms/items/${kind}/${encodeURIComponent(id)}/versions`),
  });
  const one = useQuery({
    queryKey: cmsKeys.version(kind, id, open ?? 0),
    queryFn: () => cms<VersionDiff>('GET', `/cms/items/${kind}/${encodeURIComponent(id)}/versions/${open}`),
    enabled: open !== null,
  });
  const items = list.data?.items ?? [];
  return (
    <div className="panel">
      <h3>{t('cms.versions.title')}</h3>
      {items.length === 0 && !list.isLoading && <p className="muted">{t('cms.versions.none')}</p>}
      <ol className="cms-versions">
        {items.map((v, i) => (
          <li key={v.n}>
            <button
              type="button"
              className="linkish"
              aria-expanded={open === v.n}
              onClick={() => {
                setOpen(open === v.n ? null : v.n);
              }}
            >
              <b>№{v.n}</b> · {new Date(v.savedAt).toLocaleString('az')} · {label(v.action)}
              {v.actorEmail && <span className="muted"> · {v.actorEmail}</span>}
              {i === 0 && <span className="tag"> {t('cms.versions.current')}</span>}
            </button>
            {open === v.n && (
              <div className="cms-version">
                {one.data && one.data.version.n === v.n && Object.keys(one.data.diff).length > 0 ? (
                  <>
                    <p className="muted">{t('cms.versions.diffNote')}</p>
                    <DiffView diff={one.data.diff} />
                  </>
                ) : (
                  one.data && <p className="muted">{t('cms.versions.same')}</p>
                )}
                {canRestore && i > 0 && (
                  <button
                    type="button"
                    className="btn light sm"
                    disabled={dirty}
                    onClick={() => {
                      if (window.confirm(t('cms.versions.confirm'))) onRestore(v.n);
                    }}
                  >
                    {t('cms.versions.restore')}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      {dirty && canRestore && <p className="muted">{t('cms.saveFirst')}</p>}
    </div>
  );
}
