import { ErrorBlock } from '../components/ui/ErrorBlock';
import { PageHead } from '../components/ui/PageHead';
import { paths } from '../app/paths';
import { useLineage } from '../features/ashiqs/api';
import { LineageTree } from '../features/ashiqs/LineageTree';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

export function LineagePage() {
  const { t } = useI18n();
  const q = useLineage();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.ashiqs'), to: paths.ashiqs() }, { label: t('nav.ashiqs.lineage') }]} eyebrow={t('ashiqs.eyebrow')} title={t('nav.ashiqs.lineage')} head={{ description: t('lineage.lead') }}>
        <p className="phead-lead">{t('lineage.lead')}</p>
      </PageHead>
      {q.isError ? (
        <ErrorBlock onRetry={() => void q.refetch()} />
      ) : (
        <div className="wrap section-pad">{q.isPending ? <div className="sub-skeleton skeleton" aria-busy="true" /> : <LineageTree data={q.data} />}</div>
      )}
    </div>
  );
}
