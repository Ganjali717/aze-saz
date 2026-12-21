import { PageHead } from '../components/ui/PageHead';
import { PoemList } from '../features/poems/PoemList';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

export function PoemsPage() {
  const { t } = useI18n();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.poems') }]} eyebrow={t('poems.eyebrow')} title={t('nav.poems')} head={{ description: t('poems.lead') }}>
        <p className="phead-lead">{t('poems.lead')}</p>
      </PageHead>
      <PoemList />
    </div>
  );
}
