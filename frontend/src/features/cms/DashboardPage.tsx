import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type AuditEntry, type EditorsInfo, type Note, type Principal, type Workflow } from './api';
import { Board, Online } from './Board';
import { CmsIcon } from './CmsIcon';
import { ago, greeting, personName, today } from './hello';
import { canEdit, canPublish } from './model';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Pencil, Upload } from '../../components/ui/icons';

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

// «Lövhə» (mockup V2Lovhe): the greeting, the command bar and the board;
// under it what else waits for this editor.
export function DashboardPage({ user, onSearch }: { user: Principal; onSearch: () => void }) {
  const { t } = useI18n();
  const q = useQuery({ queryKey: cmsKeys.dashboard, queryFn: () => cms<Dash>('GET', '/cms/dashboard') });
  const people = useQuery({ queryKey: cmsKeys.editors, queryFn: () => cms<EditorsInfo>('GET', '/cms/editors'), staleTime: 60_000 });
  const name = people.data?.editors.find((p) => p.id === user.id)?.name?.split(' ')[0] ?? '';
  const now = new Date();
  const d = q.data?.dashboard;
  const broken = d?.youtubeBroken ?? [];
  return (
    <div className="cms-dash">
      <div className="cms-dash-head">
        <div className="cms-hello">
          <p>{today(now)}</p>
          <h1 className="cms-title">{t(greeting(now.getHours()))}{name && `, ${name}`}</h1>
        </div>
        <Online />
      </div>
      <CommandBar user={user} waiting={canPublish(user.role) ? (d?.workflow.in_review ?? 0) : 0} onSearch={onSearch} />
      <Mentions />
      <Board user={user} />
      {broken.length > 0 && (
        <section className="panel">
          <h2>
            {t('cms.dash.ytBroken')} ({broken.length})
          </h2>
          <ul className="cms-recent">
            {broken.map((b) => (
              <li key={b.id}>
                <Link to={`${paths.cms()}/material/${b.kind}/${encodeURIComponent(b.id)}`}>{b.title || b.id}</Link> <code>{b.video}</code>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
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
        <CmsIcon name="search" />
        <span>{t('cms.command.placeholder')}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="cms-command-row">
        {canEdit(user.role, 'ashiq') && <Link to={`${paths.cms()}/yeni/ashiq`}>+ {t('cms.command.ashiq')}</Link>}
        {canEdit(user.role, 'poem') && <Link to={`${paths.cms()}/yeni/poem`}>+ {t('cms.command.poem')}</Link>}
        <Link to={`${paths.cms()}/yeni/media`}>
          <Icon of={Upload} size={16} side="before" />{t('cms.command.media')}
        </Link>
        {user.role === 'super_admin' && (
          <Link to={`${paths.cms()}/ana-sehife`}>
            <Icon of={Pencil} size={16} side="before" />{t('cms.command.home')}
          </Link>
        )}
        {waiting > 0 && (
          <Link className="gold" to={`${paths.cms()}/material?workflow=in_review`}>
            {t('cms.command.waiting').replace('{n}', String(waiting))}<Icon of={ArrowRight} size={16} side="after" />
          </Link>
        )}
      </div>
    </section>
  );
}
