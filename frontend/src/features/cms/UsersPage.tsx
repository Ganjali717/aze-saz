import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useI18n } from '../../i18n/context';
import { Avatar } from './Avatar';
import { cms, cmsKeys, type Principal, type Role, type UserInfo } from './api';
import { errorText } from './errors';
import { ago, personName, when } from './hello';
import { Choices, Menu } from './Menu';
import { ROLES } from './model';
import { Pagination, SkeletonRows } from './Pagination';
import { ExportMenu } from './ExportMenu';
import { useListUrl, type PageOf } from './paging';
import { QueryError } from './QueryError';
import { useToast } from './toastContext';
import { Icon } from '../../components/ui/Icon';
import { Check, Ellipsis } from '../../components/ui/icons';

interface Invite {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: string;
  expiresAt: string;
}
type LinkKind = 'invite' | 'password';

// What a role can do, in the words of the mockup (A12); the server's table is
// backend/internal/cms/roles.go.
const CAN = [
  { key: 'create', has: ['super_admin', 'science_editor', 'content_editor', 'media'] },
  { key: 'review', has: ['super_admin', 'science_editor'] },
  { key: 'publish', has: ['super_admin', 'science_editor'] },
  { key: 'inbox', has: ['super_admin', 'science_editor', 'content_editor'] },
  { key: 'site', has: ['super_admin'] },
  { key: 'users', has: ['super_admin'] },
] as const;

/** «Komanda» (mockup A12): editors come by a link and set up their own
 * password and authenticator. */
export function UsersPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [err, setErr] = useState('');
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<{ url: string; kind: LinkKind; who: string } | null>(null);
  const [asked, setAsked] = useState<{ text: string; go: () => void } | null>(null);
  const allowed = user.role === 'super_admin';
  const url = useListUrl('komanda', []);
  const top = useRef<HTMLDivElement>(null);
  const q = useQuery({ queryKey: [...cmsKeys.users, url.query], queryFn: () => cms<PageOf<UserInfo>>('GET', `/cms/users?${url.query}`), placeholderData: keepPreviousData, enabled: allowed });
  const invites = useQuery({ queryKey: ['cms', 'invites'], queryFn: () => cms<{ items: Invite[]; verifyMail?: boolean }>('GET', '/cms/invites'), enabled: allowed });
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const users = q.data?.items ?? [];
  const name = (u: { email: string; name?: string }) => u.name || personName(u.email);
  const act = async (f: () => Promise<unknown>) => {
    setErr('');
    setAsked(null);
    try {
      await f();
      await Promise.all([qc.invalidateQueries({ queryKey: cmsKeys.users }), qc.invalidateQueries({ queryKey: ['cms', 'invites'] })]);
      return true;
    } catch (e) {
      setErr(errorText(e, t));
      return false;
    }
  };
  const update = (u: UserInfo, role: Role, active: boolean) => act(() => cms('PUT', `/cms/users/${u.id}`, { role, active }));
  const make = (kind: LinkKind, body: object, who: string) =>
    act(async () => {
      const r = await cms<{ url: string }>('POST', '/cms/links', { kind, ...body });
      setLink({ url: r.url, kind, who });
      setInviting(false);
    });
  const choose = (u: UserInfo, v: string) => {
    if (v === 'on') void update(u, u.role, true);
    else if (v === 'off') setAsked({ text: t('cms.team.offAsk').replace('{name}', name(u)), go: () => void update(u, u.role, false) });
    else if (v === 'totp') setAsked({ text: t('cms.team.totpAsk').replace('{name}', name(u)), go: () => void act(() => cms('POST', `/cms/users/${u.id}/reset-2fa`)).then((ok) => { if (ok) toast({ text: t('cms.team.totpDone').replace('{name}', name(u)) }); }) });
    else setAsked({ text: t('cms.team.passwordAsk').replace('{name}', name(u)), go: () => void make('password', { userId: u.id }, name(u)) });
  };
  return (
    <>
      <div className="cms-site-head">
        <div>
          <p>{q.data ? t('cms.team.count').replace('{n}', String(q.data.total)) : ' '}</p>
          <h1 className="cms-title">{t('cms.rail.team')}</h1>
        </div>
        <div className="cms-moves">
          <ExportMenu list="komanda" total={q.data?.total} />
          <button type="button" className="cms-btn primary" aria-expanded={inviting} onClick={() => { setInviting(!inviting); setLink(null); }}>
            + {t('cms.team.invite')}
          </button>
        </div>
        {err && <p className="cms-site-msg" role="alert">{err}</p>}
        {asked && (
          <p className="cms-site-msg" role="alert">
            {asked.text}{' '}
            <button type="button" autoFocus className="cms-btn primary" onClick={asked.go}>{t('cms.yes')}</button>{' '}
            <button type="button" className="cms-btn" onClick={() => { setAsked(null); }}>{t('cms.cancel')}</button>
          </p>
        )}
      </div>
      <QueryError error={q.error} />
      {inviting && <InviteForm verifyMail={invites.data?.verifyMail === true} onSend={(email, who, role) => void make('invite', { email, name: who, role }, who || email)} />}
      {link && (
        <section className="cms-side-card cms-link-card" aria-labelledby="link-basliq">
          <h2 id="link-basliq">{t(`cms.team.link.${link.kind}`).replace('{name}', link.who)}</h2>
          <p>{t('cms.team.linkNote')}</p>
          <div>
            <input readOnly value={link.url} aria-label={t('cms.team.link')} onFocus={(e) => { e.target.select(); }} />
            <button
              type="button"
              className="cms-btn primary"
              onClick={() => {
                void navigator.clipboard.writeText(link.url).then(
                  () => { toast({ text: t('cms.team.copied') }); },
                  () => { toast({ text: t('cms.team.copyFailed'), error: true }); },
                );
              }}
            >
              {t('cms.team.copy')}
            </button>
          </div>
        </section>
      )}
      <div ref={top} aria-busy={q.isPending || q.isPlaceholderData} className="cms-side-card cms-team cms-sticky" tabIndex={0} role="region" aria-label={t('cms.users.title')}>
        <table>
          <thead>
            <tr>
              <th scope="col">{t('cms.team.person')}</th>
              <th scope="col">{t('cms.users.role')}</th>
              <th scope="col">{t('cms.team.status')}</th>
              <th scope="col">{t('cms.users.lastLogin')}</th>
              <th scope="col"><span className="sr-only">{t('cms.head.more')}</span></th>
            </tr>
          </thead>
          <tbody>
            {q.isPending && <SkeletonRows cols={5} rows={4} />}
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <span className="cms-person">
                    <Avatar id={u.id} email={u.email} name={u.name} picture={u.avatar} />
                    <span>
                      <b>{name(u)}</b>
                      <small>{u.email}</small>
                    </span>
                    {u.isDemo && <span className="cms-tag gold" title={t('cms.users.demoHint')}>{t('cms.users.demo')}</span>}
                  </span>
                </td>
                <td>
                  <select className="sel" aria-label={`${t('cms.users.role')}: ${name(u)}`} value={u.role} disabled={u.id === user.id} onChange={(e) => void update(u, e.target.value as Role, u.active)}>
                    {ROLES.map((r) => <option key={r} value={r}>{t(`cms.role.${r}`)}</option>)}
                  </select>
                </td>
                <td><span className={u.active ? 'cms-tag ok' : 'cms-tag'}>{t(u.active ? 'cms.users.active' : 'cms.team.off')}</span>{u.active && u.totpPending && <> <span className="cms-tag gold">{t('cms.team.totpPending')}</span></>}{u.active && u.mailUnverified && <> <span className="cms-tag bad">{t('cms.team.mailUnverified')}</span></>}</td>
                <td>{u.lastLoginAt ? <time dateTime={u.lastLoginAt} title={when(u.lastLoginAt)}>{ago(u.lastLoginAt, new Date()).text}</time> : '—'}</td>
                <td>
                  {u.id !== user.id && (
                    <Menu label={<span aria-label={`${t('cms.head.more')}: ${name(u)}`}><Icon of={Ellipsis} /></span>}>
                      <Choices
                        options={[
                          ...(u.active ? [...(u.totpPending ? [] : [{ value: 'totp', label: t('cms.team.resetTotp') }]), { value: 'password', label: t('cms.team.resetPassword') }] : []),
                          { value: u.active ? 'off' : 'on', label: t(u.active ? 'cms.team.turnOff' : 'cms.team.turnOn') },
                        ]}
                        onChoose={(v) => { choose(u, v); }}
                      />
                    </Menu>
                  )}
                </td>
              </tr>
            ))}
            {/* Open invitations come after the last editor. */}
            {q.data && url.page * url.size >= q.data.total && invites.data?.items.map((i) => {
              const old = new Date(i.expiresAt) <= new Date();
              return (
                <tr key={i.id}>
                  <td>
                    <span className="cms-person">
                      <Avatar id={i.id} email={i.email} name={i.name} />
                      <span>
                        <b>{name(i)}</b>
                        <small>{i.email}</small>
                      </span>
                    </span>
                  </td>
                  <td>{t(`cms.role.${i.role}`)}</td>
                  <td><span className={old ? 'cms-tag bad' : 'cms-tag gold'}>{t(old ? 'cms.team.expired' : 'cms.team.invited')}</span></td>
                  <td>—</td>
                  <td>
                    <Menu label={<span aria-label={`${t('cms.head.more')}: ${name(i)}`}><Icon of={Ellipsis} /></span>}>
                      <Choices
                        options={[{ value: 'again', label: t('cms.team.newLink') }, { value: 'drop', label: t('cms.team.drop') }]}
                        onChoose={(v) => {
                          if (v === 'again') void make('invite', { email: i.email, name: i.name, role: i.role }, name(i));
                          else void act(() => cms('DELETE', `/cms/invites/${i.id}`));
                        }}
                      />
                    </Menu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={url.page} size={url.size} total={q.data?.total} onPage={url.setPage} onSize={url.setSize} top={top} settled={q.isSuccess && !q.isPlaceholderData} />
      <section className="cms-side-card cms-team" tabIndex={0} aria-labelledby="rollar">
        <h2 id="rollar">{t('cms.team.can')}</h2>
        <table>
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">{t('cms.team.action')}</span></th>
              {ROLES.map((r) => <th key={r} scope="col">{t(`cms.role.${r}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {CAN.map((c) => (
              <tr key={c.key}>
                <th scope="row">{t(`cms.team.can.${c.key}`)}</th>
                {ROLES.map((r) => {
                  const has = c.has as readonly string[];
                  if (r === 'media_archivist' && has.includes('media')) return <td key={r}>{t('cms.team.can.media')}</td>;
                  return <td key={r}>{has.includes(r) ? <Icon of={Check} label={t('cms.yes')} /> : <span role="img" aria-label={t('cms.team.no')}>—</span>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function InviteForm({ verifyMail, onSend }: { verifyMail: boolean; onSend: (email: string, name: string, role: Role) => void }) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('content_editor');
  return (
    <form className="cms-side-card form cms-invite" onSubmit={(e) => { e.preventDefault(); onSend(email.trim(), name.trim(), role); }}>
      <h2>{t('cms.team.invite')}</h2>
      <label>
        {t('cms.login.email')}
        <input type="email" required autoFocus maxLength={254} value={email} aria-describedby={verifyMail ? 'cf-hint' : undefined} onChange={(e) => { setEmail(e.target.value); }} />
      </label>
      <label>
        {t('cms.team.name')}
        <input maxLength={80} value={name} onChange={(e) => { setName(e.target.value); }} />
      </label>
      <label>
        {t('cms.users.role')}
        <select value={role} onChange={(e) => { setRole(e.target.value as Role); }}>
          {ROLES.map((r) => <option key={r} value={r}>{t(`cms.role.${r}`)}</option>)}
        </select>
      </label>
      {verifyMail && <p id="cf-hint" className="note cms-invite-hint">{t('cms.team.verifyHint')}</p>}
      <button className="cms-btn primary">{t('cms.team.makeLink')}</button>
    </form>
  );
}
