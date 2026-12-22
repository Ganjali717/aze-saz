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
import { CmsTopbar } from './CmsTopbar';
import { CmsSearch } from './CmsSearch';
import { SECTIONS } from './sections';
import { useEffect, useState } from 'react';
import { useMediaQuery } from '../../lib/useMediaQuery';
import './cms.css';

// The editors' back office: its own frame (EM, CMS shell) — a compact top bar,
// a collapsible dark sidebar and the desk. No public header, topbar, mega menu
// or footer: /cms/* is routed outside the site Layout.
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
  if (session.isPending) return <div className="cms-loading" role="status">{t('page.loading')}</div>;
  if (session.isError) {
    const err = session.error;
    if (err instanceof ApiError && err.status === 503) {
      return (
        <div className="cms-solo">
          <p className="note pom">{t('cms.unavailable')}</p>
        </div>
      );
    }
    if (pathname !== paths.cmsLogin()) return <Navigate to={paths.cmsLogin()} replace />;
    return (
      <div className="cms-solo">
        <LoginPage />
      </div>
    );
  }
  if (pathname === paths.cmsLogin()) return <Navigate to={paths.cms()} replace />;
  return <Shell user={session.data} />;
}

const COLLAPSE_KEY = 'goyce.cms.sidebar';

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

function Shell({ user }: { user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const narrow = useMediaQuery('(max-width: 767px)');
  // Below 1024 px the sidebar slides in over the content.
  const drawer = useMediaQuery('(max-width: 1023px)');
  const [collapsed, setCollapsed] = useState(readCollapsed);
  // The drawer is open for the page it was opened on: navigating closes it.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (v: boolean) => { setOpenAt(v ? pathname : null); };
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching(true);
      } else if (e.key === 'Escape') {
        setOpenAt(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* storage unavailable: the choice lasts for this page only */
    }
  };
  const logout = async () => {
    await cms('POST', '/cms/logout').catch(() => undefined);
    qc.removeQueries({ queryKey: ['cms'] });
    window.location.assign(paths.cmsLogin());
  };
  const section = SECTIONS.find(([id]) => pathname.startsWith(`${paths.cms()}/${id}`)) ?? (pathname.startsWith(`${paths.cms()}/yeni`) ? SECTIONS[1] : undefined);
  const mini = collapsed && !drawer;
  return (
    <div className={`cms-root${mini ? ' mini' : ''}${drawer ? ' drawer' : ''}${open ? ' open' : ''}`}>
      <a className="skip-link" href="#cms-main">
        {t('header.skip')}
      </a>
      <CmsTopbar user={user} drawer={drawer} menuOpen={open} onMenu={() => { setOpen(!open); }} onSearch={() => { setSearching(true); }} onLogout={() => void logout()} />
      <div className="cms">
        <nav id="cms-side" className="cms-side" aria-label={t('cms.navLabel')}>
          {SECTIONS.map(([id, icon, label]) => (
            <NavLink key={id} to={`${paths.cms()}/${id}`} className={({ isActive }) => (isActive ? 'on' : undefined)} title={mini ? t(label) : undefined}>
              <span className="ico" aria-hidden="true">{icon}</span>
              <span className="lbl">{t(label)}</span>
            </NavLink>
          ))}
          {!drawer && (
            <button type="button" className="cms-fold" aria-expanded={!collapsed} aria-controls="cms-side" onClick={toggleCollapsed} title={t(collapsed ? 'cms.expand' : 'cms.collapse')}>
              <span className="ico" aria-hidden="true">{collapsed ? '»' : '«'}</span>
              <span className="lbl">{t(collapsed ? 'cms.expand' : 'cms.collapse')}</span>
            </button>
          )}
        </nav>
        {drawer && open && <button type="button" className="cms-scrim" aria-label={t('cms.close')} onClick={() => { setOpen(false); }} />}
        <main id="cms-main" className="cms-main" tabIndex={-1}>
          <div className="cms-content">
            {section && <h1 className="cms-title">{t(section[2])}</h1>}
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
        </main>
      </div>
      {searching && <CmsSearch onClose={() => { setSearching(false); }} />}
    </div>
  );
}
