import type { Publication } from '../api/types';
import { PageHead } from '../components/ui/PageHead';
import { toneAt } from '../components/ui/tone';
import { SimpleCatalog } from '../features/catalog/SimpleCatalog';
import { PublicationCard } from '../features/library/PublicationCard';
import { useI18n } from '../i18n/context';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function LibraryPage() {
  const { t } = useI18n();
  const { taxonomy, option } = useLabels();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('library.title') }]} eyebrow={t('library.eyebrow')} title={t('library.title')} head={{ description: t('library.lead') }}>
        <p className="phead-lead">{t('library.lead')}</p>
      </PageHead>
      <SimpleCatalog<Publication>
        path="/publications"
        searchPlaceholder={t('library.searchPlaceholder')}
        facets={[
          { key: 'type', title: t('library.type'), label: (v) => taxonomy('pub_type', v) },
          { key: 'field', title: t('library.field'), label: (v) => v },
          { key: 'rights', title: t('library.rights'), label: (v) => option('rights', v) },
        ]}
        render={(items) => (
          <div className="grid g3">
            {items.map((p, i) => (
              <PublicationCard key={p.id} pub={p} tone={toneAt(i)} />
            ))}
          </div>
        )}
      />
    </div>
  );
}
