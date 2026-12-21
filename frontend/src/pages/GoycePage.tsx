import { Link, useParams } from 'react-router-dom';
import type { ArchiveItem } from '../api/types';
import { goyceSections, paths, type GoyceSection } from '../app/paths';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { PageHead } from '../components/ui/PageHead';
import { toneAt } from '../components/ui/tone';
import { goycePageSlug } from '../features/about/pages';
import { TextPage } from '../features/about/TextPage';
import { ArchiveCard } from '../features/archive/ArchiveCard';
import { useCatalog } from '../features/catalog/api';
import { ListBody } from '../features/catalog/ListBody';
import { Districts } from '../features/goyce/Districts';
import { Gallery } from '../features/goyce/Gallery';
import { GoyceHavas } from '../features/goyce/GoyceHavas';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

const PHOTO_FILTER = { type: 'foto-arxiv' };

function Photos() {
  const { t } = useI18n();
  const list = useCatalog<ArchiveItem>('/archive', PHOTO_FILTER);
  return (
    <>
      <h2>{t('nav.goyce.fotolar')}</h2>
      <p className="muted">{t('goyce.photosLead')}</p>
      <Gallery />
      <h3 className="h-gap">{t('goyce.archivePhotos')}</h3>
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
          {list.items.map((a, i) => (
            <ArchiveCard key={a.id} item={a} tone={toneAt(i)} />
          ))}
        </div>
      </ListBody>
    </>
  );
}

// TZ v2 §3.B.5: the interactive map stays in the structure but is closed.
function MapSoon() {
  const { t } = useI18n();
  return (
    <div className="empty map-soon" role="status">
      <p className="eyebrow">{t('nav.soon')}</p>
      <h2>{t('nav.goyce.xerite')}</h2>
      <p>{t('goyce.mapSoon')}</p>
    </div>
  );
}

function SectionBody({ section }: { section: GoyceSection }) {
  const { t } = useI18n();
  const slug = goycePageSlug[section];
  if (section === 'muhit' && slug)
    return (
      <>
        <TextPage slug={slug} lead={t('goyce.muhitLead')} />
        <GoyceHavas />
      </>
    );
  if (section === 'meclisler' && slug) return <TextPage slug={slug} lead={t('goyce.meclisLead')} />;
  if (slug) return <TextPage slug={slug} />;
  if (section === 'rayonlar')
    return (
      <>
        <h2>{t('nav.goyce.rayonlar')}</h2>
        <p className="muted">{t('goyce.districtsLead')}</p>
        <Districts />
      </>
    );
  if (section === 'fotolar') return <Photos />;
  return <MapSoon />;
}

// «Göyçə» section with sub-sections in TZ v2 §3.B order.
export function GoycePage() {
  const { t } = useI18n();
  const { section } = useParams();
  const current = (section ?? 'umumi') as GoyceSection;
  if (!goyceSections.includes(current)) return <NotFoundBlock />;
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('goyce.title'), to: paths.goyce() }, { label: t(`nav.goyce.${current}`) }]} eyebrow={t('goyce.eyebrow')} title={t('goyce.title')} head={{ description: t('goyce.lead') }}>
        <p className="phead-lead">{t('goyce.lead')}</p>
      </PageHead>
      <div className="wrap layout section-pad">
        <nav className="side subnav" aria-label={t('nav.goyce')}>
          <ul>
            {goyceSections.map((s) => (
              <li key={s}>
                <Link className={s === current ? 'facet-opt on' : 'facet-opt'} to={paths.goyceSection(s)} aria-current={s === current ? 'page' : undefined}>
                  <span>{t(`nav.goyce.${s}`)}</span>
                  {s === 'xerite' && <span className="soon">{t('nav.soon')}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="results">
          <SectionBody section={current} />
        </div>
      </div>
    </div>
  );
}
