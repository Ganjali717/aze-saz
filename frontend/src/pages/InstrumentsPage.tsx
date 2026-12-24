import { useQuery } from '@tanstack/react-query';
import { queries } from '../api/queries';
import type { Instrument } from '../api/types';
import { PageHead } from '../components/ui/PageHead';
import { SideCard } from '../components/ui/Part';
import { toneAt } from '../components/ui/tone';
import { useCatalog } from '../features/catalog/api';
import { ListBody } from '../features/catalog/ListBody';
import { SazAnatomy } from '../features/home/SazAnatomy';
import { InstrumentCard } from '../features/instruments/InstrumentCard';
import { InstrumentFacts } from '../features/instruments/InstrumentFacts';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';
import '../features/home/home.css';

const NO_FILTERS = {};

/** The saz and the other instruments (mockup S12). */
export function InstrumentsPage() {
  const { t } = useI18n();
  const list = useCatalog<Instrument>('/instruments', NO_FILTERS);
  const saz = useQuery(queries.instrument('saz')).data;
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.ashiqs.instruments') }]} eyebrow={t('instruments.eyebrow')} title={t('instruments.title')} head={{ description: t('instruments.lead') }}>
        <p className="phead-lead">{t('instruments.lead')}</p>
      </PageHead>
      <div className="saz-top">
        <SazAnatomy model />
      </div>
      <div className="wrap profile-body prof">
        <section className="prof-main" aria-labelledby="instruments-all">
          <h2 id="instruments-all">{t('instruments.all')}</h2>
          <ListBody
            loading={list.isPending}
            error={list.isError}
            onRetry={() => void list.refetch()}
            empty={list.isSuccess && list.items.length === 0}
            hasMore={list.hasNextPage}
            loadingMore={list.isFetchingNextPage}
            onMore={() => void list.fetchNextPage()}
            skeletons={3}
          >
            <div className="grid g3">
              {list.items.map((ins, i) => (
                <InstrumentCard key={ins.id} instrument={ins} tone={toneAt(i)} />
              ))}
            </div>
          </ListBody>
        </section>
        {saz && (
          <aside className="prof-side" aria-label={t('profile.facts')}>
            <SideCard title={saz.name}>
              <InstrumentFacts of={saz} />
            </SideCard>
          </aside>
        )}
      </div>
    </div>
  );
}
