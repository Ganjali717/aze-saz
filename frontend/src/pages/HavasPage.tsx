import { PageHead } from '../components/ui/PageHead';
import { HavaList } from '../features/havas/HavaList';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

export function HavasPage() {
  const { t } = useI18n();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.havas') }]} eyebrow={t('havas.eyebrow')} title={t('nav.havas')} head={{ description: t('havas.lead') }}>
        <p className="phead-lead">{t('havas.lead')}</p>
      </PageHead>
      <HavaList />
    </div>
  );
}
