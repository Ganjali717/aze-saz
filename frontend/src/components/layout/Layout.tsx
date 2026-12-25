import { Suspense, useLayoutEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { brand } from '../../config/brand';
import { useI18n } from '../../i18n/context';
import { RadioProvider } from '../../features/radio/radio';
import { applyVision, useVision } from '../../features/vision/vision';
import '../../features/vision/vision.css';
import { ErrorBoundary } from './ErrorBoundary';
import { useSite } from '../../api/site';
import { Footer } from './Footer';
import { SiteBanner } from './SiteBanner';
import { Header } from './Header';
import { Topbar } from './Topbar';
import { ScrollToTop } from './ScrollToTop';
import './layout.css';

export function Layout() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const site = useSite();
  // Maintenance closes the public pages; the CMS stays open for editors.
  const closed = site?.maintenance.on === true && pathname !== '/cms' && !pathname.startsWith('/cms/');
  const vision = useVision();
  useLayoutEffect(() => {
    applyVision(vision);
    return () => { applyVision(null); };
  }, [vision]);
  return (
    <RadioProvider>
      <ScrollToTop />
      <a className="skip-link" href="#main">
        {t('header.skip')}
      </a>
      <Topbar />
      <Header />
      <SiteBanner />
      <main id="main" className="site-main" tabIndex={-1} data-source={brand.siteUrl + pathname}>
        {closed ? (
          <section className="wrap maintenance">
            <h1>{t('maintenance.title')}</h1>
            <p>{site.maintenance.message ?? t('maintenance.text')}</p>
          </section>
        ) : (
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<div className="wrap page-loading" role="status">{t('page.loading')}</div>}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>
      <Footer />
    </RadioProvider>
  );
}
