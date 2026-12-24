import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type AuditEntry, type Note, type Principal, type Workflow } from './api';
import { CmsIcon } from './CmsIcon';
import { ago, greeting, personName, today, when } from './hello';
import { canEdit, canPublish } from './model';
import { useActionLabel, useLabel } from './msg';
import { errorText } from './errors';

export interface Dash {
  dashboard: {
    workflow: Partial<Record<Workflow, number>>;
    byKind: Record<string, Partial<Record<Workflow, number>>>;
    newInbox: number | null;
    trash: number | null;
    redirects: number | null;
    recentAudit: AuditEntry[];
    youtubeBroken?: { kind: string; id: string; title: string; video: string }[];
  };
  sitemap?: { urls: number; builtAt: string };
}

const FLOW: Workflow[] = ['draft', 'in_edit', 'in_review', 'approved', 'published', 'archived'];

// «Lövhə»: the greeting and the command bar of mockup V2Lovhe, then what is
// waiting for whom. The board with its stages replaces the counters in C8.
export function DashboardPage({ user, onSearch }: { user: Principal; onSearch: () => void }) {
  const { t } = useI18n();
  const now = new Date();
  return (
    <>
      <div className="cms-hello">
        <p>{today(now)}</p>
        <h1 className="cms-title">{t(greeting(now.getHours()))}</h1>
      </div>
      <Mentions />
      <Counters user={user} onSearch={onSearch} />
    </>
  );
}

// Open comments that name the editor («@nigar.m»).
function Mentions() {
  const { t } = useI18n();
  const q = useQuery({ queryKey: cmsKeys.mentions, queryFn: () => cms<{ items?: Note[] }>('GET', '/cms/mentions'), refetchInterval: 60_000 });
  const items = q.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section className="panel cms-mentions" aria-label={t('cms.team.mentions')}>
      <h3>{t('cms.team.mentions')}</h3>
      <ul>
        {items.map((c) => (
          <li key={c.id}>
            <Link to={`${paths.cms()}/material/${c.kind ?? ''}/${encodeURIComponent(c.itemId ?? '')}`}>
              <b>{personName(c.authorEmail)}</b>: {c.body}
            </Link>{' '}
            <time dateTime={c.createdAt}>{ago(c.createdAt, new Date()).text}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CommandBar({ user, waiting, onSearch }: { user: Principal; waiting: number; onSearch: () => void }) {
  const { t } = useI18n();
  return (
    <section className="cms-command" aria-label={t('cms.command.label')}>
      <button type="button" className="cms-command-box" aria-keyshortcuts="Control+K" onClick={onSearch}>
        <CmsIcon name="search" size={20} />
        <span>{t('cms.command.placeholder')}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="cms-command-row">
        {canEdit(user.role, 'ashiq') && <Link to={`${paths.cms()}/yeni/ashiq`}>+ {t('cms.command.ashiq')}</Link>}
        {canEdit(user.role, 'poem') && <Link to={`${paths.cms()}/yeni/poem`}>+ {t('cms.command.poem')}</Link>}
        <Link to={`${paths.cms()}/yeni/media`}>
          <span aria-hidden="true">⬆</span> {t('cms.command.media')}
        </Link>
        {user.role === 'super_admin' && (
          <Link to={`${paths.cms()}/ayarlar`}>
            <span aria-hidden="true">✎</span> {t('cms.command.home')}
          </Link>
        )}
        {waiting > 0 && (
          <Link className="gold" to={`${paths.cms()}/material?workflow=in_review`}>
            {t('cms.command.waiting').replace('{n}', String(waiting))} <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
    </section>
  );
}

function Counters({ user, onSearch }: { user: Principal; onSearch: () => void }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const act = useActionLabel();
  const q = useQuery({ queryKey: cmsKeys.dashboard, queryFn: () => cms<Dash>('GET', '/cms/dashboard') });
  if (q.isError || !q.data) {
    return (
      <>
        <CommandBar user={user} waiting={0} onSearch={onSearch} />
        {q.isError ? <p className="note pom" role="alert">{errorText(q.error, t)}</p> : <p role="status">{t('page.loading')}</p>}
      </>
    );
  }
  const d = q.data.dashboard;
  const kinds = Object.keys(d.byKind).sort();
  const tile = (label: string, n: number | null | undefined, to: string) =>
    n === null || n === undefined ? null : (
      <Link className="cms-tile" to={to}>
        <b>{n}</b>
        <span>{label}</span>
      </Link>
    );
  const waiting = (d.workflow.in_review ?? 0) + (d.workflow.approved ?? 0);
  return (
    <div className="cms-dash">
      <CommandBar user={user} waiting={canPublish(user.role) ? (d.workflow.in_review ?? 0) : 0} onSearch={onSearch} />
      <section className="panel">
        <h2>{t('cms.dash.title')}</h2>
        <div className="cms-tiles">
          {tile(t('cms.dash.waiting'), user.role === 'content_editor' || user.role === 'media_archivist' ? null : waiting, `${paths.cms()}/material?workflow=in_review`)}
          {tile(t('cms.dash.inbox'), d.newInbox, `${paths.cms()}/moderasiya`)}
          {tile(t('cms.dash.drafts'), d.workflow.draft ?? 0, `${paths.cms()}/material?workflow=draft`)}
          {tile(t('cms.dash.published'), d.workflow.published ?? 0, `${paths.cms()}/material?workflow=published`)}
          {tile(t('cms.nav.trash'), d.trash, `${paths.cms()}/zibil`)}
          {tile(t('cms.seo.redirects'), d.redirects, `${paths.cms()}/seo`)}
          {q.data.sitemap && tile(t('cms.dash.sitemap'), q.data.sitemap.urls, `${paths.cms()}/seo`)}
        </div>
      </section>
      <section className="panel">
        <h2>{t('cms.dash.byKind')}</h2>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('cms.dash.byKind')}>
          <table className="t">
            <thead>
              <tr>
                <th scope="col">{t('cms.col.type')}</th>
                {FLOW.map((w) => (
                  <th scope="col" key={w} className="num">
                    {t(`cms.wf.${w}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {kinds.map((k) => (
                <tr key={k}>
                  <td>
                    <Link to={`${paths.cms()}/material?kind=${k}`}>{lbl(`cms.kind.${k}`, k)}</Link>
                  </td>
                  {FLOW.map((w) => {
                    const n = d.byKind[k]?.[w];
                    return (
                      <td key={w} className="num">
                        {n ? <Link to={`${paths.cms()}/material?kind=${k}&workflow=${w}`}>{n}</Link> : <span className="nil">—</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {d.youtubeBroken && d.youtubeBroken.length > 0 && (
        <section className="panel">
          <h2>
            {t('cms.dash.ytBroken')} ({d.youtubeBroken.length})
          </h2>
          <ul className="cms-recent">
            {d.youtubeBroken.map((b) => (
              <li key={b.id}>
                <Link to={`${paths.cms()}/material/${b.kind}/${encodeURIComponent(b.id)}`}>{b.title || b.id}</Link> <code>{b.video}</code>
              </li>
            ))}
          </ul>
        </section>
      )}
      {d.recentAudit.length > 0 && (
        <section className="panel">
          <h2>{t('cms.dash.recent')}</h2>
          <ul className="cms-recent">
            {d.recentAudit.map((e) => (
              <li key={e.id}>
                {when(e.at)} · {e.actor} · {act(e.action)}
                {e.entityId && <code> {e.entityId}</code>}
              </li>
            ))}
          </ul>
          <Link to={`${paths.cms()}/audit`}>{t('cms.nav.audit')} →</Link>
        </section>
      )}
    </div>
  );
}
