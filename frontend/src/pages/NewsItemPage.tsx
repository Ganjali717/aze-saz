import { RichText } from '../components/rich/RichText';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, StatusBadge } from '../components/ui/Badges';
import { DetailState } from '../components/ui/DetailState';
import { PagePicture } from '../components/ui/Picture';
import { PageHead } from '../components/ui/PageHead';
import { PrevNext } from '../components/ui/PrevNext';
import { NewsCard } from '../features/news/NewsCard';
import { useI18n } from '../i18n/context';
import { formatDate } from '../lib/format';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function NewsItemPage() {
  const { t, lang } = useI18n();
  const { taxonomy } = useLabels();
  const { slug = '' } = useParams();
  const q = useQuery(queries.news(slug));
  return (
    <DetailState query={q}>
      {(n) => (
        <article>
          <PageHead crumbs={[{ label: t('nav.news'), to: paths.news() }, { label: n.title }]} eyebrow={taxonomy('news_category', n.category)} title={n.title} head={{ type: 'article', description: n.lead }}>
            <div className="phead-badges">
              <span className="date">{formatDate(n.date, lang) ?? t('meta.dateUnknown')}</span>
              <StatusBadge status={n.sourceStatus} />
              <Marks of={n} />
            </div>
          </PageHead>
          <div className="wrap section-pad">
            <PagePicture of={n.image} />
            <p className="lead-text">{n.lead}</p>
            {n.body && <RichText of={n} field="body" plain={n.body} />}
            <PrevNext prev={n.prev} next={n.next} to={paths.newsItem} label={t('news.prevNext')} />
            {n.other.length > 0 && (
              <section className="rel-group" aria-labelledby="news-other">
                <h2 id="news-other">{t('news.other')}</h2>
                <div className="grid g3">
                  {n.other.slice(0, 3).map((o) => (
                    <NewsCard key={o.id} news={o} tone="parch" />
                  ))}
                </div>
              </section>
            )}
          </div>
        </article>
      )}
    </DetailState>
  );
}
