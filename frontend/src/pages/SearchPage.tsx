import { PageHead } from '../components/ui/PageHead';
import { SearchView } from '../features/search/SearchView';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

export function SearchPage() {
  const { t } = useI18n();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('search.label') }]} eyebrow={t('search.eyebrow')} title={t('search.pageTitle')} head={{ noindex: true }}>
        <p className="phead-lead">{t('search.lead')}</p>
      </PageHead>
      <SearchView />
    </div>
  );
}
