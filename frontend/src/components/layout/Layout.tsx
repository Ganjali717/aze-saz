import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { useI18n } from '../../i18n/context';
import { Footer } from './Footer';
import { Header } from './Header';
import { Topbar } from './Topbar';
import './layout.css';

export function Layout() {
  const { t } = useI18n();
  return (
    <>
      <a className="skip-link" href="#main">
        {t('header.skip')}
      </a>
      <Topbar />
      <Header />
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<div className="wrap page-loading" role="status">{t('page.loading')}</div>}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
