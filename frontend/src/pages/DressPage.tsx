import { PageHead } from '../components/ui/PageHead';
import { paths } from '../app/paths';
import { Dress } from '../features/geyim/Dress';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

/** «Aşıq geyimi»: a page of its own (Ganjali 24.12). */
export function DressPage() {
  const { t } = useI18n();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.ashiqs'), to: paths.ashiqs() }, { label: t('dress.title') }]} eyebrow={t('nav.ashiqs')} title={t('dress.title')} head={{ description: t('dress.lead') }}>
        <p className="phead-lead">{t('dress.lead')}</p>
      </PageHead>
      <Dress alone />
    </div>
  );
}
