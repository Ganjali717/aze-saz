import { paths } from '../app/paths';
import { useLineage } from '../features/ashiqs/api';
import { LineageChain } from '../features/ashiqs/LineageChain';
import { MapSection } from '../features/goyce/MapSection';
import { AshiqOfWeek } from '../features/home/AshiqOfWeek';
import { useHome } from '../features/home/api';
import { Hero } from '../features/home/Hero';
import { HomeSearch } from '../features/home/HomeSearch';
import { SazAnatomy } from '../features/home/SazAnatomy';
import { Section } from '../features/home/Section';
import { SubmitCall } from '../features/home/SubmitCall';
import { Tunes } from '../features/home/Tunes';
import { VerseOfDay } from '../features/home/VerseOfDay';
import { NewsCard } from '../features/news/NewsCard';
import { useI18n } from '../i18n/context';
import { useHead } from '../lib/head';
import '../features/home/home.css';

// Home page, blocks in the order of mockup V2Home. A block without anything
// to show is left out; the page builder starts from the same list
// (cms/site/blockModel.ts, builtinHome).
export function HomePage() {
  const { t } = useI18n();
  const home = useHome();
  const lineage = useLineage();
  useHead({ description: t('home.meta') });
  const d = home.data;
  const loading = home.isPending;
  const skeletons = (n: number) => Array.from({ length: n }, (_, i) => <div key={i} className="card skeleton" aria-hidden="true" />);
  return (
    <div className="page home">
      <Hero hava={d ? (d.havaOfWeek ?? d.havas[0]) : undefined} counts={d?.counts} />
      <HomeSearch hava={d?.havaOfWeek} />
      {home.isError && (
        <div className="wrap">
          <div className="notice" role="alert">
            {t('home.error')}{' '}
            <button type="button" className="link" onClick={() => void home.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        </div>
      )}
      {d?.ashiqOfWeek && <AshiqOfWeek week={d.ashiqOfWeek} />}
      {(loading || (d?.havas.length ?? 0) > 0) && (
        <Section id="home-havas" eyebrow={t('home.tunes.eyebrow')} title={t('home.tunes.title')} more={{ to: paths.havas(), label: t('home.havas.all') }}>
          {d ? <Tunes havas={d.havas} /> : <div className="grid g4" aria-busy="true">{skeletons(4)}</div>}
        </Section>
      )}
      {(lineage.data?.edges.length ?? 0) > 0 && lineage.data && (
        <Section id="home-lineage" eyebrow={t('home.lineage.eyebrow')} title={t('home.lineage.title')} more={{ to: paths.lineage(), label: t('block.lineage.all') }}>
          <LineageChain data={lineage.data} />
        </Section>
      )}
      <MapSection id="home-map" />
      <VerseOfDay verses={d?.verses ?? []} />
      <SazAnatomy />
      {(loading || (d?.news.length ?? 0) > 0) && (
        <Section id="home-news" eyebrow={t('home.news.eyebrow')} title={t('home.news.title')} more={{ to: paths.news(), label: t('home.news.all') }}>
          <div className="grid g3" aria-busy={loading || undefined}>
            {d ? d.news.map((n) => <NewsCard key={n.id} news={n} tone="parch" />) : skeletons(3)}
          </div>
        </Section>
      )}
      <SubmitCall />
    </div>
  );
}
