import { Link } from 'react-router-dom';
import type { News } from '../../api/types';
import { paths } from '../../app/paths';
import { CardMarks } from '../../components/ui/CardMarks';
import { Picture } from '../../components/ui/Picture';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { formatDate } from '../../lib/format';
import { useLabels } from '../../lib/labels';

// A news item of mockup S17: the picture, the date, the title.
export function NewsTile({ news, tone }: { news: News; tone: ArtTone }) {
  const { t, lang } = useI18n();
  const { taxonomy } = useLabels();
  const Title = `h${String(useHeadingLevel())}` as 'h2' | 'h3' | 'h4';
  return (
    <article className="clip news-tile">
      <div className={`clip-art art-${tone}`} aria-hidden="true">
        {news.image && news.image.srcs.length > 0 ? <Picture of={{ ...news.image, alt: '' }} sizes="(max-width: 860px) 100vw, 400px" /> : <i className="buta" />}
      </div>
      <p className="clip-date">{[formatDate(news.date, lang) ?? t('meta.dateUnknown'), taxonomy('news_category', news.category)].join(' · ')}</p>
      <Title>
        <Link className="card-link" to={paths.newsItem(news.slug)}>
          {news.title}
        </Link>
      </Title>
      {news.lead && <p>{news.lead}</p>}
      <CardMarks of={news} />
    </article>
  );
}
