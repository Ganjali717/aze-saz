import type { Instrument } from '../api/types';
import { paths } from '../app/paths';
import { PageHead } from '../components/ui/PageHead';
import { toneAt } from '../components/ui/tone';
import { useCatalog } from '../features/catalog/api';
import { ListBody } from '../features/catalog/ListBody';
import { InstrumentCard } from '../features/instruments/InstrumentCard';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

const NO_FILTERS = {};

export function InstrumentsPage() {
  const { t } = useI18n();
  const list = useCatalog<Instrument>('/instruments', NO_FILTERS);
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.ashiqs'), to: paths.ashiqs() }, { label: t('nav.ashiqs.instruments') }]} eyebrow={t('ashiqs.eyebrow')} title={t('nav.ashiqs.instruments')} head={{ description: t('instruments.lead') }}>
        <p className="phead-lead">{t('instruments.lead')}</p>
      </PageHead>
      <div className="wrap section-pad">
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
      </div>
    </div>
  );
}
