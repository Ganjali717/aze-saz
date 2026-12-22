import { NavEditor } from './NavEditor';
import { DashboardPage } from './DashboardPage';
import { SeoPage } from './SeoPage';
import { TrashPage } from './TrashPage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, setCsrf, type Principal } from './api';
import { AuditPage } from './AuditPage';
import { Desk } from './Desk';
import { Inbox } from './Inbox';
import { ItemEditor } from './ItemEditor';
import { LoginPage } from './LoginPage';
import { MediaPage } from './MediaPage';
import { SettingsPage } from './SettingsPage';
import { UsersPage } from './UsersPage';
import { useMediaQuery } from '../../lib/useMediaQuery';
import './cms.css';

// The editors' back office (M3): prototype v2 «Redaksiya iş masası» — a dark
// sidebar and the desk, inside the site layout.
export function CmsApp() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const session = useQuery({
    queryKey: cmsKeys.session,
    queryFn: async () => {
      const s = await cms<{ user: Principal }>('GET', '/cms/session');
      setCsrf(s.user.csrfToken);
      return s.user;
    },
    retry: false,
    staleTime: 60_000,
  });
  if (session.isPending) return <div className="wrap page-loading" role="status">{t('page.loading')}</div>;
  if (session.isError) {
    const err = session.error;
    if (err instanceof ApiError && err.status === 503) {
      return (
        <div className="wrap section-pad">
          <p className="note pom">{t('cms.unavailable')}</p>
        </div>
      );
    }
    if (pathname !== paths.cmsLogin()) return <Navigate to={paths.cmsLogin()} replace />;
    return <LoginPage />;
  }
  if (pathname === paths.cmsLogin()) return <Navigate to={paths.cms()} replace />;
  return <Shell user={session.data} />;
}

const SECTIONS = [
  ['panel', '◈', 'cms.nav.dashboard'],
  ['material', '▤', 'cms.nav.material'],
  ['moderasiya', '⚑', 'cms.nav.moderation'],
  ['media', '▶', 'cms.nav.media'],
  ['istifadeci', '☺', 'cms.nav.users'],
  ['audit', '⧗', 'cms.nav.audit'],
  ['seo', '⌕', 'cms.nav.seo'],
  ['menyu', '☰', 'cms.nav.menus'],
  ['zibil', '♻', 'cms.nav.trash'],
  ['ayarlar', '⚙', 'cms.nav.settings'],
] as const;

function Shell({ user }: { user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const narrow = useMediaQuery('(max-width: 767px)');
  const logout = async () => {
    await cms('POST', '/cms/logout').catch(() => undefined);
    qc.removeQueries({ queryKey: ['cms'] });
    window.location.assign(paths.cmsLogin());
  };
  return (
    <div className="page cms">
      <nav className="cms-side" aria-label={t('cms.navLabel')}>
        {SECTIONS.map(([id, icon, label]) => (
          <NavLink key={id} to={`${paths.cms()}/${id}`} className={({ isActive }) => (isActive ? 'on' : undefined)}>
            <span aria-hidden="true">{icon}</span>
            <span className="lbl">{t(label)}</span>
          </NavLink>
        ))}
        <NavLink to={paths.home()} className="back">
          <span aria-hidden="true">←</span>
          <span className="lbl">{t('cms.back')}</span>
        </NavLink>
      </nav>
      <div className="cms-main">
        <div className="cms-head">
          <div>
            <div className="eyebrow">{t('cms.eyebrow')}</div>
            <h1 className="cms-title">{t('cms.title')}</h1>
          </div>
          <div className="cms-user">
            <span>
              {user.email} · <b>{t(`cms.role.${user.role}`)}</b>
            </span>
            <button type="button" className="btn light sm" onClick={() => void logout()}>
              {t('cms.logout')}
            </button>
          </div>
        </div>
        {narrow && <p className="note">{t('cms.narrow')}</p>}
        <Routes>
          <Route index element={<Navigate to="panel" replace />} />
          <Route path="panel" element={<DashboardPage user={user} />} />
          <Route path="material" element={<Desk user={user} />} />
          <Route path="material/:kind/:id" element={<ItemEditor user={user} />} />
          <Route path="yeni/:kind" element={<ItemEditor user={user} create />} />
          <Route path="moderasiya" element={<Inbox user={user} />} />
          <Route path="media" element={<MediaPage />} />
          <Route path="istifadeci" element={<UsersPage user={user} />} />
          <Route path="audit" element={<AuditPage user={user} />} />
          <Route path="zibil" element={<TrashPage user={user} />} />
          <Route path="seo" element={<SeoPage user={user} />} />
          <Route path="menyu" element={<NavEditor user={user} />} />
          <Route path="ayarlar" element={<SettingsPage user={user} />} />
          <Route path="*" element={<Navigate to="panel" replace />} />
        </Routes>
      </div>
    </div>
  );
}
