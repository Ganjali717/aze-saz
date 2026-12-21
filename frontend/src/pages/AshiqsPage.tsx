import { PageHead } from '../components/ui/PageHead';
import { AshiqList } from '../features/ashiqs/AshiqList';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

export function AshiqsPage() {
  const { t } = useI18n();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('ashiqs.title') }]} eyebrow={t('ashiqs.eyebrow')} title={t('ashiqs.title')} head={{ description: t('ashiqs.lead') }}>
        <p className="phead-lead">{t('ashiqs.lead')}</p>
      </PageHead>
      <AshiqList />
    </div>
  );
}
