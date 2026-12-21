import type { MediaCard as MediaCardData } from '../api/types';
import { paths } from '../app/paths';
import { PageHead } from '../components/ui/PageHead';
import { toneAt } from '../components/ui/tone';
import { SimpleCatalog } from '../features/catalog/SimpleCatalog';
import { MediaCard } from '../features/media/MediaCard';
import { useI18n } from '../i18n/context';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function MediaListPage() {
  const { t } = useI18n();
  const { taxonomy, option } = useLabels();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.archive'), to: paths.media() }, { label: t('nav.archive.media') }]} eyebrow={t('nav.archive')} title={t('nav.archive.media')} head={{ description: t('media.lead') }}>
        <p className="phead-lead">{t('media.lead')}</p>
      </PageHead>
      <SimpleCatalog<MediaCardData>
        path="/media"
        searchPlaceholder={t('media.searchPlaceholder')}
        facets={[
          { key: 'type', title: t('library.type'), label: (v) => taxonomy('media_type', v) },
          { key: 'kind', title: t('media.kind'), label: (v) => option('mediaKinds', v) },
        ]}
        render={(items) => (
          <div className="grid g3">
            {items.map((m, i) => (
              <MediaCard key={m.id} media={m} tone={toneAt(i + 2)} />
            ))}
          </div>
        )}
      />
    </div>
  );
}
