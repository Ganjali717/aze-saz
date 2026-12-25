import dressUrl from '@assets/geyim.webp';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import type { ArchiveItem } from '../api/types';
import { goyceSections, paths, type GoyceSection } from '../app/paths';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { PageHead } from '../components/ui/PageHead';
import { SubNav } from '../components/ui/SubNav';
import { toneAt } from '../components/ui/tone';
import { goycePageSlug } from '../features/about/pages';
import { TextPage } from '../features/about/TextPage';
import { ArchiveCard } from '../features/archive/ArchiveCard';
import { useCatalog } from '../features/catalog/api';
import { ListBody } from '../features/catalog/ListBody';
import { Districts } from '../features/goyce/Districts';
import { Gallery } from '../features/goyce/Gallery';
import { GoyceHavas } from '../features/goyce/GoyceHavas';
import { VillageMap } from '../features/goyce/VillageMap';
import { ThingCard } from '../features/instruments/ThingCard';
import type { MessageKey } from '../i18n/az';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

const PHOTO_FILTER = { type: 'foto-arxiv' };

function Photos() {
  const { t } = useI18n();
  const list = useCatalog<ArchiveItem>('/archive', PHOTO_FILTER);
  return (
    <>
      <Gallery />
      <h2 className="h-gap">{t('goyce.archivePhotos')}</h2>
      <ListBody
        loading={list.isPending}
        error={list.isLoadingError}
        onRetry={() => void list.refetch()}
        empty={list.isSuccess && list.items.length === 0}
        hasMore={list.hasNextPage}
        loadingMore={list.isFetchingNextPage}
        moreError={list.isFetchNextPageError}
        onMore={() => void list.fetchNextPage()}
        skeletons={3}
      >
        <div className="grid g3">
          {list.items.map((a, i) => (
            <ArchiveCard key={a.id} item={a} tone={toneAt(i)} />
          ))}
        </div>
      </ListBody>
    </>
  );
}

/** The dress has a page of its own; here is the way to it (Ganjali 24.12). */
function DressLink() {
  const { t } = useI18n();
  return (
    <div className="things">
      <ThingCard to={paths.dress()} title={t('dress.title')} line={t('dress.card')} model art={<img src={dressUrl} alt="" width={840} height={1280} loading="lazy" />} />
    </div>
  );
}

function SectionBody({ section }: { section: GoyceSection }) {
  const slug = goycePageSlug[section];
  if (section === 'rayonlar') return <Districts />;
  if (section === 'fotolar') return <Photos />;
  return (
    <>
      {(section === 'umumi' || section === 'xerite') && <VillageMap />}
      {slug && <TextPage slug={slug} noLead />}
      {section === 'muhit' && <GoyceHavas />}
      {section === 'muhit' && <DressLink />}
    </>
  );
}

const leads: Partial<Record<GoyceSection, MessageKey>> = {
  rayonlar: 'goyce.districtsLead',
  muhit: 'goyce.muhitLead',
  meclisler: 'goyce.meclisLead',
  fotolar: 'goyce.photosLead',
};

/** «Göyçə» (mockup S13): the map with the villages first, the other parts of
 * the section as pills in the head. */
export function GoycePage() {
  const { t, tn } = useI18n();
  const { section } = useParams();
  const current = (section ?? 'umumi') as GoyceSection;
  const places = useQuery(queries.places());
  if (!goyceSections.includes(current)) return <NotFoundBlock />;
  const n = (places.data?.items ?? []).filter((p) => p.level !== 'mahal').length;
  const key = leads[current];
  const lead = key ? t(key) : n > 0 ? tn(n, 'goyce.mapLead') : t('goyce.lead');
  return (
    <div className="page">
      <PageHead
        crumbs={[{ label: t('nav.goyce'), to: paths.goyce() }, ...(section ? [{ label: t(`nav.goyce.${current}`) }] : [])]}
        eyebrow={t('goyce.eyebrow')}
        title={key ? t(`nav.goyce.${current}`) : t('goyce.title')}
        head={{ description: key ? lead : t('goyce.lead') }}
      >
        <p className="phead-lead">{lead}</p>
        <SubNav label={t('nav.goyce')} items={goyceSections.map((s) => ({ to: paths.goyceSection(s), label: t(`nav.goyce.${s}`), current: s === current }))} />
      </PageHead>
      <div className="wrap section-pad text-section">
        <SectionBody section={current} />
      </div>
    </div>
  );
}
