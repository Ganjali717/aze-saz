import { PagePicture } from '../components/ui/Picture';
import { RichText } from '../components/rich/RichText';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../components/ui/Badges';
import { DetailState } from '../components/ui/DetailState';
import { PageHead } from '../components/ui/PageHead';
import { SourcesInline } from '../components/ui/SourcesInline';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';
import { Pending } from '../components/ui/Pending';

// Bibliographic record. The full text is never linked here: files arrive
// with the media pipeline (M3.5) and only for rights that allow it.
export function PublicationPage() {
  const { t } = useI18n();
  const { taxonomy, option } = useLabels();
  const { slug = '' } = useParams();
  const q = useQuery(queries.publication(slug));
  return (
    <DetailState query={q}>
      {(p) => (
        <article>
          <PageHead crumbs={[{ label: t('nav.library'), to: paths.library() }, { label: p.title }]} eyebrow={taxonomy('pub_type', p.type)} title={p.title} head={{ type: 'article', description: describe(taxonomy('pub_type', p.type), p.authors.join(', '), p.year !== null && String(p.year), p.field) }}>
            <div className="phead-badges">
              <StatusBadge status={p.sourceStatus} />
              <RightsBadge rights={p.rights} />
              <Marks of={p} />
            </div>
            <p className="phead-lead">{p.authors.join(', ') || t('library.authorsUnknown')}</p>
          </PageHead>
          <div className="wrap prof">
            <div className="prof-main">
              <PagePicture of={p.image} />
              <h2>{t('library.abstract')}</h2>
              {p.abstract ? <RichText of={p} field="abstract" plain={p.abstract} /> : <Pending>{t('library.abstractPending')}</Pending>}
              <h2 className="h-gap">{t('profile.tab.sources')}</h2>
              <SourcesInline items={p.sources} />
            </div>
            <aside className="prof-side" aria-label={t('profile.facts')}>
              <dl className="kv">
                <dt>{t('library.type')}</dt>
                <dd>{taxonomy('pub_type', p.type)}</dd>
                <dt>{t('library.authors')}</dt>
                <dd>{p.authors.join(', ') || t('library.authorsUnknown')}</dd>
                <dt>{t('library.year')}</dt>
                <dd>{p.year ?? t('profile.yearsUnknown')}</dd>
                <dt>{t('library.field')}</dt>
                <dd>{p.field ?? '—'}</dd>
                <dt>{t('library.rights')}</dt>
                <dd>{option('rights', p.rights)}</dd>
              </dl>
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
