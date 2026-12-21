import { PageHead } from '../components/ui/PageHead';
import { PoemList } from '../features/poems/PoemList';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

export function PoemsPage() {
  const { t } = useI18n();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('poems.title') }]} eyebrow={t('poems.eyebrow')} title={t('poems.title')} head={{ description: t('poems.lead') }}>
        <p className="phead-lead">{t('poems.lead')}</p>
      </PageHead>
      <PoemList />
    </div>
  );
}
