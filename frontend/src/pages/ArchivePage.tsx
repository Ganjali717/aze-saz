import type { ArchiveItem } from '../api/types';
import { paths } from '../app/paths';
import { PageHead } from '../components/ui/PageHead';
import { toneAt } from '../components/ui/tone';
import { ArchiveCard } from '../features/archive/ArchiveCard';
import { SimpleCatalog } from '../features/catalog/SimpleCatalog';
import { useI18n } from '../i18n/context';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function ArchivePage() {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.archive'), to: paths.media() }, { label: t('nav.archive.digital') }]} eyebrow={t('nav.archive')} title={t('nav.archive.digital')} head={{ description: t('archive.lead') }}>
        <p className="phead-lead">{t('archive.lead')}</p>
      </PageHead>
      <SimpleCatalog<ArchiveItem>
        path="/archive"
        searchPlaceholder={t('archive.searchPlaceholder')}
        facets={[{ key: 'type', title: t('library.type'), label: (v) => taxonomy('archive_type', v) }]}
        render={(items) => (
          <div className="grid g3">
            {items.map((a, i) => (
              <ArchiveCard key={a.id} item={a} tone={toneAt(i)} />
            ))}
          </div>
        )}
      />
    </div>
  );
}
