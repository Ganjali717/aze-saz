import type { News } from '../api/types';
import { PageHead } from '../components/ui/PageHead';
import { SimpleCatalog } from '../features/catalog/SimpleCatalog';
import { NewsCard } from '../features/news/NewsCard';
import { useI18n } from '../i18n/context';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function NewsListPage() {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.news') }]} eyebrow={t('home.news.eyebrow')} title={t('nav.news')} head={{ description: t('news.lead') }}>
        <p className="phead-lead">{t('news.lead')}</p>
      </PageHead>
      <SimpleCatalog<News>
        path="/news"
        searchPlaceholder={t('news.searchPlaceholder')}
        facets={[{ key: 'category', title: t('lessons.category'), label: (v) => taxonomy('news_category', v) }]}
        render={(items) => (
          <div className="grid g3">
            {items.map((n) => (
              <NewsCard key={n.id} news={n} tone="parch" />
            ))}
          </div>
        )}
      />
    </div>
  );
}
