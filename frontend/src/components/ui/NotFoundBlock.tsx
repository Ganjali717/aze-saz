import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { SearchForm } from '../../features/search/SearchForm';
import { useI18n } from '../../i18n/context';
import { useHead } from '../../lib/head';
import '../../features/catalog/catalog.css';

/** 404 (mockup S23): say it, offer the search and the way back. */
export function NotFoundBlock() {
  const { t } = useI18n();
  useHead({ title: t('notFound.title'), noindex: true });
  return (
    <div className="wrap not-found">
      <h1>
        <span>{t('notFound.title')}</span> {t('notFound.heading')}
      </h1>
      <p>{t('notFound.text')}</p>
      <SearchForm placeholder={t('search.placeholder')} />
      <p className="not-found-links">
        <Link to={paths.home()}>{t('header.home')}</Link>
        <Link to={paths.ashiqs()}>{t('nav.ashiqs')}</Link>
        <Link to={paths.havas()}>{t('nav.havas')}</Link>
      </p>
    </div>
  );
}
