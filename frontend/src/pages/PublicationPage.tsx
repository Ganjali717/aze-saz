import { PagePicture } from '../components/ui/Picture';
import { RichText } from '../components/rich/RichText';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../components/ui/Badges';
import { CopyButton } from '../components/ui/CopyButton';
import { DetailState } from '../components/ui/DetailState';
import { PageHead } from '../components/ui/PageHead';
import { PeopleRefs } from '../components/ui/PeopleRefs';
import { Part, SideCard } from '../components/ui/Part';
import { SourcesInline } from '../components/ui/SourcesInline';
import { useI18n } from '../i18n/context';
import { BookCover } from '../features/library/PublicationRow';
import { cite } from '../features/library/cite';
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
            <p className="phead-lead">{[p.authors.join(', ') || t('library.authorsUnknown'), p.field, p.year].filter(Boolean).join(' · ')}</p>
            <div className="phead-actions">
              <CopyButton text={cite(p)} label={t('library.cite')} />
            </div>
          </PageHead>
          <div className="wrap profile-body prof">
            <div className="prof-main">
              <PagePicture of={p.image} />
              <Part id="xulase" title={t('library.abstract')}>
                {p.abstract ? <RichText of={p} field="abstract" plain={p.abstract} /> : <Pending>{t('library.abstractPending')}</Pending>}
              </Part>
              {p.ashiqs && p.ashiqs.length > 0 && (
                <Part id="asiqlar" title={t('library.about')}>
                  <PeopleRefs items={p.ashiqs} />
                </Part>
              )}
              {p.sources.length > 0 && (
                <Part id="menbeler" title={t('profile.tab.sources')}>
                  <SourcesInline items={p.sources} />
                </Part>
              )}
            </div>
            <aside className="prof-side" aria-label={t('profile.facts')}>
              <BookCover pub={p} tone="teal" />
              <SideCard title={t('library.biblio')}>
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
              </SideCard>
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
