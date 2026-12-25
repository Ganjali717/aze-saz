import { Link } from 'react-router-dom';
import { PageHead } from '../components/ui/PageHead';
import { PLAIN, setVision } from '../features/vision/vision';
import { VisionForm } from '../features/vision/VisionForm';
import { paths } from '../app/paths';
import { useI18n } from '../i18n/context';
import { Icon } from '../components/ui/Icon';
import { ArrowRight } from '../components/ui/icons';

// «Hər kəs üçün oxunaqlı» (mockup S24Gorme): the vision mode as a page, for
// those who look for it in the footer or in a search.
export function VisionPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHead crumbs={[{ label: t('vis.title') }]} eyebrow={t('vis.eyebrow')} title={t('vis.pageTitle')}>
        <p className="lead">{t('vis.pageLead')}</p>
      </PageHead>
      <div className="wrap vis-page">
        <section className="vis-card" aria-labelledby="vis-page-t">
          <h2 id="vis-page-t">{t('vis.title')}</h2>
          <p>{t('vis.kept')}</p>
          <VisionForm />
          <div className="vis-foot">
            <button type="button" className="btn light" onClick={() => { setVision(PLAIN); }}>
              {t('vis.reset')}
            </button>
          </div>
        </section>
        <div>
          <section className="vis-sample" aria-label={t('vis.sample')}>
            <p className="eyebrow">{t('vis.sample')}</p>
            <h2>{t('vis.sampleTitle')}</h2>
            <p>{t('vis.sampleText')}</p>
            <Link to={paths.poems()}>{t('vis.sampleLink')}<Icon of={ArrowRight} size={16} side="after" /></Link>
          </section>
          <ul>
            <li>{t('vis.note1')}</li>
            <li>{t('vis.note2')}</li>
            <li>{t('vis.note3')}</li>
          </ul>
        </div>
      </div>
    </>
  );
}
