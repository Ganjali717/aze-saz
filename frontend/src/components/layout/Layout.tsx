import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { brand } from '../../config/brand';
import { useI18n } from '../../i18n/context';
import { ErrorBoundary } from './ErrorBoundary';
import { Footer } from './Footer';
import { Header } from './Header';
import { Topbar } from './Topbar';
import './layout.css';

export function Layout() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  return (
    <>
      <a className="skip-link" href="#main">
        {t('header.skip')}
      </a>
      <Topbar />
      <Header />
      <main id="main" tabIndex={-1} data-source={brand.siteUrl + pathname}>
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<div className="wrap page-loading" role="status">{t('page.loading')}</div>}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
    </>
  );
}
