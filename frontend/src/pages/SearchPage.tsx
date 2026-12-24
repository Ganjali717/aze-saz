import { SearchView } from '../features/search/SearchView';
import { useI18n } from '../i18n/context';
import { useHead } from '../lib/head';
import '../features/catalog/catalog.css';

export function SearchPage() {
  const { t } = useI18n();
  useHead({ title: t('search.pageTitle'), noindex: true });
  return (
    <div className="page">
      <SearchView />
    </div>
  );
}
