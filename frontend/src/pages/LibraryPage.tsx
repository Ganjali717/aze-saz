import type { Publication } from '../api/types';
import { toneAt } from '../components/ui/tone';
import { SimpleCatalog } from '../features/catalog/SimpleCatalog';
import { PublicationRow } from '../features/library/PublicationRow';
import { useI18n } from '../i18n/context';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function LibraryPage() {
  const { t } = useI18n();
  const { taxonomy, option } = useLabels();
  return (
    <div className="page">
      <SimpleCatalog<Publication>
        head={{ crumbs: [{ label: t('library.title') }], eyebrow: t('library.eyebrow'), title: t('library.title'), lead: t('library.lead'), noun: 'noun.publications' }}
        path="/publications"
        searchPlaceholder={t('library.searchPlaceholder')}
        tabs={{ key: 'group', options: [{ id: undefined, label: t('library.all') }, { id: 'kitablar', label: t('library.books') }, { id: 'meqaleler', label: t('library.articles') }] }}
        facets={[
          { key: 'type', title: t('library.type'), label: (v) => taxonomy('pub_type', v) },
          { key: 'field', title: t('library.field'), label: (v) => v },
          { key: 'rights', title: t('library.rights'), label: (v) => option('rights', v) },
        ]}
        render={(items) => (
          <ul className="books">
            {items.map((p, i) => (
              <PublicationRow key={p.id} pub={p} tone={toneAt(i)} />
            ))}
          </ul>
        )}
      />
    </div>
  );
}
