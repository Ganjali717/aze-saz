import { RichText } from '../components/rich/RichText';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, StatusBadge } from '../components/ui/Badges';
import { CopyButton } from '../components/ui/CopyButton';
import { DetailState } from '../components/ui/DetailState';
import { PagePicture } from '../components/ui/Picture';
import { PageHead } from '../components/ui/PageHead';
import { PrevNext } from '../components/ui/PrevNext';
import { toneAt } from '../components/ui/tone';
import { NewsTile } from '../features/news/NewsTile';
import { useI18n } from '../i18n/context';
import { formatDate } from '../lib/format';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';
import { Icon } from '../components/ui/Icon';
import { ArrowRight } from '../components/ui/icons';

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
          <div className="wrap section-pad news-body">
            <PagePicture of={n.image} />
            <p className="lead-text">{n.lead}</p>
            {n.body && <RichText of={n} field="body" plain={n.body} />}
            <p className="news-foot">
              <CopyButton link label={t('news.share')} />
              <Link className="link" to={paths.news()}>
                {t('home.news.all')}<Icon of={ArrowRight} size={16} side="after" />
              </Link>
            </p>
            <PrevNext prev={n.prev} next={n.next} to={paths.newsItem} label={t('news.prevNext')} />
            {n.other.length > 0 && (
              <section className="rel-group" aria-labelledby="news-other">
                <h2 id="news-other">{t('news.other')}</h2>
                <div className="grid g3">
                  {n.other.slice(0, 3).map((o, i) => (
                    <NewsTile key={o.id} news={o} tone={toneAt(i)} />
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
