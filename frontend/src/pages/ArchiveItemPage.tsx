import { PagePicture } from '../components/ui/Picture';
import { RichText } from '../components/rich/RichText';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../components/ui/Badges';
import { DetailState } from '../components/ui/DetailState';
import { PageHead } from '../components/ui/PageHead';
import { SideCard } from '../components/ui/Part';
import { PrevNext } from '../components/ui/PrevNext';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import { formatDate } from '../lib/format';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';
import { Pending } from '../components/ui/Pending';

export function ArchiveItemPage() {
  const { t, lang } = useI18n();
  const { taxonomy, option } = useLabels();
  const { slug = '' } = useParams();
  const q = useQuery(queries.archive(slug));
  return (
    <DetailState query={q}>
      {(a) => (
        <article>
          <PageHead crumbs={[{ label: t('nav.archive.digital'), to: paths.archive() }, { label: a.title }]} eyebrow={taxonomy('archive_type', a.type)} title={a.title} head={{ description: describe(t('nav.archive.digital'), taxonomy('archive_type', a.type), a.description) }}>
            <div className="phead-badges">
              <StatusBadge status={a.sourceStatus} />
              <RightsBadge rights={a.rights} />
              <Marks of={a} />
            </div>
          </PageHead>
          <div className="wrap profile-body prof">
            <div className="prof-main">
              {a.image ? (
                <PagePicture of={a.image} />
              ) : (
                <div className="archive-art art-parch strung" aria-hidden="true">
                <span className="glyph">{a.glyph}</span>
              </div>
              )}
              {a.description ? <RichText of={a} field="description" plain={a.description} /> : <Pending>{t('archive.descriptionPending')}</Pending>}
              <PrevNext prev={a.prev} next={a.next} to={paths.archiveItem} label={t('archive.prevNext')} />
            </div>
            <aside className="prof-side" aria-label={t('profile.facts')}>
              <SideCard title={t('media.facts')}>
              <dl className="kv">
                <dt>{t('library.type')}</dt>
                <dd>{taxonomy('archive_type', a.type)}</dd>
                <dt>{t('archive.date')}</dt>
                <dd>{formatDate(a.date, lang) ?? t('profile.yearsUnknown')}</dd>
                <dt>{t('library.rights')}</dt>
                <dd>{option('rights', a.rights)}</dd>
              </dl>
              </SideCard>
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
