import type { News } from '../../api/types';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { formatDate } from '../../lib/format';
import { useLabels } from '../../lib/labels';
import { Icon } from '../../components/ui/Icon';
import { Newspaper } from '../../components/ui/icons';

// Tags: category · date · source status.
export function NewsCard({ news, tone }: { news: News; tone: ArtTone }) {
  const { t, lang } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <Card
      to={paths.newsItem(news.slug)}
      glyph={<Icon of={Newspaper} />}
      tone={tone}
      tags={[taxonomy('news_category', news.category), formatDate(news.date, lang) ?? t('meta.dateUnknown')]}
      status={news.sourceStatus}
      isSample={news.isSample}
      isDraft={news.isDraft}
      title={news.title}
      titleLevel="h4"
      text={<p>{news.lead}</p>}
      action={t('card.read')}
    />
  );
}
