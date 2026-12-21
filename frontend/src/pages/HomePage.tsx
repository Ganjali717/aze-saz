import type { ReactNode } from 'react';
import { paths } from '../app/paths';
import { toneAt } from '../components/ui/tone';
import { AshiqCard } from '../features/ashiqs/AshiqCard';
import { HavaCard } from '../features/havas/HavaCard';
import { useHome } from '../features/home/api';
import { HavaOfWeek } from '../features/home/HavaOfWeek';
import { Hero } from '../features/home/Hero';
import { HomeSearch } from '../features/home/HomeSearch';
import { QuickAccess } from '../features/home/QuickAccess';
import { SazAnatomy } from '../features/home/SazAnatomy';
import { Section } from '../features/home/Section';
import { SubmitCall } from '../features/home/SubmitCall';
import { PublicationCard } from '../features/library/PublicationCard';
import { MediaCard } from '../features/media/MediaCard';
import { NewsCard } from '../features/news/NewsCard';
import { useI18n } from '../i18n/context';
import { useHead } from '../lib/head';
import '../features/home/home.css';

// Home page, blocks in prototype-v2 order; everything below the hero comes
// from GET /home. While it loads, grids keep their height (skeletons, no
// CLS). An empty editors' slot hides its block.
export function HomePage() {
  const { t } = useI18n();
  const home = useHome();
  useHead({ description: t('home.hero.lead') });
  const d = home.data;
  const loading = home.isPending;
  // Show a block while loading (skeleton) or when it has items.
  const show = (items: unknown[] | undefined) => loading || (items?.length ?? 0) > 0;

  return (
    <div className="page home">
      <Hero havaOfWeek={d?.havaOfWeek} />
      <HomeSearch havaOfWeek={d?.havaOfWeek} />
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
      <QuickAccess counts={d?.counts} />
      <SazAnatomy />

      {show(d?.ashiqs) && (
        <Section id="home-ashiqs" eyebrow={t('home.ashiqs.eyebrow')} title={t('home.ashiqs.title')} more={{ to: paths.ashiqs(), label: t('home.ashiqs.all') }}>
          <Grid cols={3} loading={loading} skeletons={3}>
            {d?.ashiqs.map((a, i) => <AshiqCard key={a.id} ashiq={a} tone={toneAt(i)} />)}
          </Grid>
        </Section>
      )}

      {(show(d?.havas) || d?.havaOfWeek) && (
        <Section id="home-havas" eyebrow={t('home.havas.eyebrow')} title={t('home.havas.title')} more={{ to: paths.havas(), label: t('home.havas.all') }}>
          {d?.havaOfWeek && <HavaOfWeek hava={d.havaOfWeek} />}
          {show(d?.havas) && (
            <Grid cols={3} loading={loading} skeletons={6}>
              {d?.havas.map((h, i) => <HavaCard key={h.id} hava={h} tone={toneAt(i + 1)} />)}
            </Grid>
          )}
        </Section>
      )}

      {show(d?.publications) && (
        <Section id="home-library" tinted eyebrow={t('home.library.eyebrow')} title={t('home.library.title')} more={{ to: paths.library(), label: t('home.library.all') }}>
          <Grid cols={4} loading={loading} skeletons={4}>
            {d?.publications.map((p, i) => <PublicationCard key={p.id} pub={p} tone={toneAt(i)} />)}
          </Grid>
        </Section>
      )}

      {show(d?.media) && (
        <Section id="home-media" eyebrow={t('home.media.eyebrow')} title={t('home.media.title')} more={{ to: paths.media(), label: t('home.media.all') }}>
          <Grid cols={3} loading={loading} skeletons={3}>
            {d?.media.map((m, i) => <MediaCard key={m.id} media={m} tone={toneAt(i + 2)} />)}
          </Grid>
        </Section>
      )}

      {show(d?.news) && (
        <Section id="home-news" eyebrow={t('home.news.eyebrow')} title={t('home.news.title')} more={{ to: paths.news(), label: t('home.news.all') }}>
          <Grid cols={3} loading={loading} skeletons={3}>
            {d?.news.map((n) => <NewsCard key={n.id} news={n} tone="parch" />)}
          </Grid>
        </Section>
      )}

      <SubmitCall />
    </div>
  );
}

function Grid({ cols, loading, skeletons, children }: { cols: 2 | 3 | 4; loading: boolean; skeletons: number; children: ReactNode }) {
  return (
    <div className={`grid g${cols}`} aria-busy={loading || undefined}>
      {loading ? Array.from({ length: skeletons }, (_, i) => <div key={i} className="card skeleton" aria-hidden="true" />) : children}
    </div>
  );
}
