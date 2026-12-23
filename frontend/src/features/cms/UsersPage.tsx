import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import { QueryError } from './QueryError';
import { cms, cmsKeys, type Principal, type Role, type UserInfo } from './api';
import { ROLES } from './model';
import { when } from './hello';
import { errorText } from './errors';

// «İstifadəçilər və rollar» (super_admin). New editors are created with the
// CLI (`api user create`), which shows the TOTP key once.
export function UsersPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [err, setErr] = useState('');
  const allowed = user.role === 'super_admin';
  const q = useQuery({ queryKey: cmsKeys.users, queryFn: () => cms<{ items: UserInfo[] }>('GET', '/cms/users'), enabled: allowed });
  if (!allowed) return <p className="note">{t('cms.noAccess')}</p>;
  const update = async (u: UserInfo, role: Role, active: boolean) => {
    setErr('');
    try {
      await cms('PUT', `/cms/users/${u.id}`, { role, active });
      await qc.invalidateQueries({ queryKey: cmsKeys.users });
    } catch (e) {
      setErr(errorText(e, t));
    }
  };
  return (
    <div className="panel">
      <QueryError error={q.error} />
      <h2>{t('cms.users.title')}</h2>
      {err && <p className="note pom" role="alert">{err}</p>}
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('cms.users.title')}>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">{t('cms.login.email')}</th>
              <th scope="col">{t('cms.users.role')}</th>
              <th scope="col">{t('cms.users.active')}</th>
              <th scope="col">{t('cms.users.lastLogin')}</th>
            </tr>
          </thead>
          <tbody>
            {q.data?.items.map((u) => (
              <tr key={u.id}>
                <td>
                  {u.email}
                  {u.isDemo && (
                    <>
                      {' '}
                      <span className="badge demo" title={t('cms.users.demoHint')}>
                        {t('cms.users.demo')}
                      </span>
                    </>
                  )}
                </td>
                <td>
                  <select className="sel" aria-label={t('cms.users.role')} value={u.role} disabled={u.id === user.id} onChange={(e) => void update(u, e.target.value as Role, u.active)}>
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t(`cms.role.${r}`)}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input type="checkbox" aria-label={t('cms.users.active')} checked={u.active} disabled={u.id === user.id} onChange={(e) => void update(u, u.role, e.target.checked)} />
                </td>
                <td className="nowrap">{u.lastLoginAt ? when(u.lastLoginAt) : <span className="nil">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">{t('cms.users.cli')}</p>
    </div>
  );
}
