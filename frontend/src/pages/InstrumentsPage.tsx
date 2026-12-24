import dressUrl from '@assets/geyim.webp';
import { Link } from 'react-router-dom';
import type { Instrument } from '../api/types';
import { paths } from '../app/paths';
import { ErrorBlock } from '../components/ui/ErrorBlock';
import { HeadingLevelContext } from '../components/ui/headingLevel';
import { PageHead } from '../components/ui/PageHead';
import { useCatalog } from '../features/catalog/api';
import { InstrumentCard } from '../features/instruments/InstrumentCard';
import { ThingCard } from '../features/instruments/ThingCard';
import { useI18n } from '../i18n/context';
import { editorHere } from '../lib/editorHere';
import '../features/catalog/catalog.css';

const NO_FILTERS = {};

/** The instruments to choose from, and the way to the dress (Ganjali 24.12). */
export function InstrumentsPage() {
  const { t } = useI18n();
  const list = useCatalog<Instrument>('/instruments', NO_FILTERS);
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.ashiqs'), to: paths.ashiqs() }, { label: t('nav.ashiqs.instruments') }]} eyebrow={t('instruments.eyebrow')} title={t('instruments.title')} head={{ description: t('instruments.lead') }}>
        <p className="phead-lead">{t('instruments.lead')}</p>
      </PageHead>
      <HeadingLevelContext.Provider value={2}>
        <div className="wrap things-page" aria-busy={list.isPending}>
          {list.isError && <ErrorBlock onRetry={() => void list.refetch()} />}
          {list.isSuccess && list.items.length === 0 && (
            <div className="things-empty">
              <p>{t('instruments.empty')}</p>
              {editorHere() && <p role="note">{t('instruments.emptyEditor')} <Link to={`${paths.cms()}/yeni/instrument`}>{t('instruments.emptyAdd')}</Link></p>}
            </div>
          )}
          <div className="things">
            {list.isPending && [0, 1].map((i) => <div key={i} className="thing skeleton" aria-hidden="true"><div className="thing-art" /><div className="thing-body" /></div>)}
            {list.items.map((ins) => <InstrumentCard key={ins.id} instrument={ins} />)}
            {!list.isPending && <ThingCard to={paths.dress()} title={t('dress.title')} line={t('dress.card')} model art={<img src={dressUrl} alt="" width={840} height={1280} loading="lazy" />} />}
          </div>
          {list.hasNextPage && (
            <div className="more"><button type="button" className="btn light" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{t('list.more')}</button></div>
          )}
        </div>
      </HeadingLevelContext.Provider>
    </div>
  );
}
