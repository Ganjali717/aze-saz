import type { News } from '../api/types';
import { SimpleCatalog } from '../features/catalog/SimpleCatalog';
import { NewsTile } from '../features/news/NewsTile';
import { toneAt } from '../components/ui/tone';
import { useI18n } from '../i18n/context';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function NewsListPage() {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <div className="page">
      <SimpleCatalog<News>
        head={{ crumbs: [{ label: t('news.title') }], eyebrow: t('news.eyebrow'), title: t('news.title'), lead: t('news.lead') }}
        path="/news"
        searchPlaceholder={t('news.searchPlaceholder')}
        facets={[{ key: 'category', title: t('lessons.category'), label: (v) => taxonomy('news_category', v) }]}
        render={(items) => (
          <div className="grid g3">
            {items.map((n, i) => (
              <NewsTile key={n.id} news={n} tone={toneAt(i)} />
            ))}
          </div>
        )}
      />
    </div>
  );
}
