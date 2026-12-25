import '../../i18n/office';
import { DashboardPage, type Dash } from './DashboardPage';
import { SeoPage } from './SeoPage';
import { TrashPage } from './TrashPage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { I18nProvider } from '../../i18n/I18nProvider';
import { cms, cmsKeys, setCsrf, type EditorsInfo, type Principal } from './api';
import { AuditPage } from './AuditPage';
import { MaterialsPage } from './MaterialsPage';
import { Inbox } from './Inbox';
import { ItemEditor } from './ItemEditor';
import { LoginPage } from './LoginPage';
import { ProfilePage } from './ProfilePage';
import { rememberNames } from './hello';
import { NewPage } from './NewPage';
import { MediaLibrary } from './MediaLibrary';
import { TranslationsPage } from './TranslationsPage';
import { SettingsPage } from './SettingsPage';
import { UsersPage } from './UsersPage';
import { CmsRail } from './CmsRail';
import { CmsSearch } from './CmsSearch';
import { NAV, entryOf, flat, navFor } from './sections';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePanel } from './usePanel';
import { markEditor } from '../../lib/editorHere';
import { useMediaQuery } from '../../lib/useMediaQuery';
import './cms.css';
import { ToastProvider } from './Toasts';

const JoinPage = lazy(() => import('./JoinPage').then((m) => ({ default: m.JoinPage })));
const ForgotPage = lazy(() => import('./ForgotPage').then((m) => ({ default: m.ForgotPage })));
const ResetPage = lazy(() => import('./ResetPage').then((m) => ({ default: m.ResetPage })));
// The site builder is a chunk of its own: most editors never open it.
const LineageBuilder = lazy(() => import('./lineage/LineageBuilder').then((m) => ({ default: m.LineageBuilder })));
const MenusScreen = lazy(() => import('./site/MenusScreen').then((m) => ({ default: m.MenusScreen })));
const PageBuilder = lazy(() => import('./site/PageBuilder').then((m) => ({ default: m.PageBuilder })));
const PagesScreen = lazy(() => import('./site/PagesScreen').then((m) => ({ default: m.PagesScreen })));
const ThemeEditor = lazy(() => import('./site/ThemeEditor').then((m) => ({ default: m.ThemeEditor })));
const site = (screen: ReactNode) => <Suspense fallback={null}>{screen}</Suspense>;

// /cms/sehifeler/ashiqs, /cms/sehifeler/s/fond.
function BuilderAt({ user }: { user: Principal }) {
  const name = useParams()['*'] ?? '';
  return <PageBuilder key={name} user={user} name={name} />;
}

/** /cms/items/… is the address of the API, and what people take from a log or
 * a message; the page of a material is /cms/material/…. */
function OldItemAddress() {
  const { kind = '', id } = useParams();
  const { search, hash } = useLocation();
  const to = id ? `/${encodeURIComponent(kind)}/${encodeURIComponent(id)}` : '';
  return <Navigate to={{ pathname: `${paths.cms()}/material${to}`, search: id ? search : kind ? `?kind=${encodeURIComponent(kind)}` : '', hash }} replace />;
}

// The editors' back office: its own frame (mockup V2Lovhe) — the navigation
// rail and the page. No public header, topbar, mega menu or footer: /cms/* is
// routed outside the site Layout.
export function CmsApp() {
  // A link of the team or of a letter works without a session, and with
  // somebody's else.
  const { pathname } = useLocation();
  const Open = pathname === paths.cmsJoin() ? JoinPage : pathname === paths.cmsForgot() ? ForgotPage : pathname === paths.cmsReset() ? ResetPage : null;
  // The office speaks Azerbaijani whatever the visitor chose on the site.
  return <I18nProvider>{Open ? <Suspense fallback={null}><Open /></Suspense> : <Office />}</I18nProvider>;
}

function Office() {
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
    return <LoginPage />;
  }
  if (pathname === paths.cmsLogin()) return <Navigate to={paths.cms()} replace />;
  return (
    <ToastProvider>
      <Shell user={session.data} />
    </ToastProvider>
  );
}

function Shell({ user }: { user: Principal }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const phone = useMediaQuery('(max-width: 767px)');
  const [panel, togglePanel] = usePanel();
  // The phone menu is open for the page it was opened on: navigating closes it.
  const [openAt, setOpenAt] = useState<string | null>(null);
  // Counts openings: the dialog reports its closing a moment later, and that
  // must not close a search opened again in between.
  const opened = useRef(0);
  const [searching, setSearching] = useState(0);
  const search = useCallback(() => {
    opened.current += 1;
    setSearching(opened.current);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpenAt(null);
        search();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [search]);
  useEffect(() => { markEditor(true); }, []);
  const logout = async () => {
    markEditor(false);
    await cms('POST', '/cms/logout').catch(() => undefined);
    qc.removeQueries({ queryKey: ['cms'] });
    window.location.assign(paths.cmsLogin());
  };
  // The badge of «Müraciət»; shared with the board.
  const dash = useQuery({ queryKey: cmsKeys.dashboard, queryFn: () => cms<Dash>('GET', '/cms/dashboard'), staleTime: 30_000 });
  const people = useQuery({ queryKey: cmsKeys.editors, queryFn: () => cms<EditorsInfo>('GET', '/cms/editors'), staleTime: 60_000 });
  useEffect(() => { if (people.data) rememberNames(people.data.editors); }, [people.data]);
  const nav = navFor(user.role);
  const segment = pathname.slice(paths.cms().length + 1).split('/')[0] ?? '';
  const current = entryOf(nav, segment);
  const section = flat(NAV).find((s) => s.id === segment) ?? (segment === 'yeni' ? { id: 'yeni', label: 'cms.nav.material' as const } : undefined);
  const tabs = current?.tabs && current.tabs.length > 1 && !pathname.startsWith(`${paths.cms()}/material/`) && segment !== 'yeni' && (
    <nav className="cms-tabs" aria-label={t(current.label)}>
      {current.tabs.map((x) => (
        <Link key={x.id} to={`${paths.cms()}/${x.id}`} aria-current={x.id === segment ? 'page' : undefined}>
          {t(x.label)}
        </Link>
      ))}
    </nav>
  );
  // These screens draw their own heading.
  const ownHead = segment === 'panel' || segment === 'profil' || segment === 'moderasiya' || ['audit', 'zibil', 'seo', 'ayarlar', 'secere'].includes(segment) || segment === 'istifadeci' || ['menyu', 'futer', 'ust-zolaq', 'ana-sehife', 'tema'].includes(segment) || pathname.startsWith(`${paths.cms()}/sehifeler/`) || segment === 'media' || pathname === `${paths.cms()}/material` || pathname === `${paths.cms()}/yeni` || /\/(material|yeni)\/[^/]+/.test(pathname);
  return (
    <div className={`cms-root${phone ? ' phone' : panel ? ' panel-open' : ''}`}>
      <a className="skip-link" href="#cms-main">
        {t('header.skip')}
      </a>
      <CmsRail
        user={user}
        nav={nav}
        current={current}
        inbox={dash.data?.dashboard.newInbox ?? 0}
        phone={phone}
        open={panel}
        onToggle={togglePanel}
        menuOpen={openAt === pathname}
        onMenu={(v) => { setOpenAt(v ? pathname : null); }}
        onSearch={search}
        onLogout={() => void logout()}
      />
      <main id="cms-main" className="cms-main" tabIndex={-1}>
        <div className="cms-content">
          {section && !ownHead && <h1 className="cms-title">{t(section.label)}</h1>}
          {(!ownHead || ['menyu', 'ayarlar', 'seo', 'audit'].includes(current?.id ?? '') || segment === 'zibil') && tabs}
          <Routes>
            <Route index element={<Navigate to="panel" replace />} />
            <Route path="panel" element={<DashboardPage user={user} onSearch={search} />} />
            <Route path="material" element={<MaterialsPage user={user} tabs={tabs} />} />
            <Route path="secere" element={<Suspense fallback={<p role="status">{t('page.loading')}</p>}><LineageBuilder user={user} tabs={tabs} /></Suspense>} />
            <Route path="material/:kind/:id" element={<ItemEditor user={user} />} />
            <Route path="yeni" element={<NewPage user={user} />} />
            <Route path="yeni/:kind" element={<ItemEditor user={user} create />} />
            <Route path="moderasiya" element={<Inbox user={user} />} />
            <Route path="media" element={<MediaLibrary user={user} />} />
            <Route path="profil" element={<ProfilePage user={user} />} />
            <Route path="istifadeci" element={<UsersPage user={user} />} />
            <Route path="tercume" element={<TranslationsPage />} />
            <Route path="audit" element={<AuditPage user={user} />} />
            <Route path="zibil" element={<TrashPage user={user} />} />
            <Route path="seo" element={<SeoPage user={user} />} />
            <Route path="menyu" element={site(<MenusScreen user={user} what="menu" />)} />
            <Route path="futer" element={site(<MenusScreen user={user} what="footer" />)} />
            <Route path="ust-zolaq" element={site(<MenusScreen user={user} what="topbar" />)} />
            <Route path="ana-sehife" element={site(<PageBuilder user={user} name="home" />)} />
            <Route path="sehifeler" element={site(<PagesScreen user={user} />)} />
            <Route path="sehifeler/*" element={site(<BuilderAt user={user} />)} />
            <Route path="tema" element={site(<ThemeEditor user={user} />)} />
            <Route path="ayarlar" element={<SettingsPage user={user} />} />
            <Route path="items/:kind?" element={<OldItemAddress />} />
            <Route path="items/:kind/:id" element={<OldItemAddress />} />
            {/* An address of its own: a relative one is added to the unknown one, for ever. */}
            <Route path="*" element={<Navigate to={`${paths.cms()}/panel`} replace />} />
          </Routes>
        </div>
      </main>
      {searching > 0 && <CmsSearch key={searching} nav={nav} role={user.role} onClose={() => { setSearching((n) => (n === searching ? 0 : n)); }} />}
    </div>
  );
}
