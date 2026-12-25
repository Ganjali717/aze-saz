import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import type { PublicationDetail } from '../api/types';
import { paths } from '../app/paths';
import { DetailState } from '../components/ui/DetailState';
import { ErrorBlock } from '../components/ui/ErrorBlock';
import { PageHead } from '../components/ui/PageHead';
import { Pending } from '../components/ui/Pending';
import { DownloadLink } from '../features/library/ReadLinks';
import { Reader } from '../features/reader/Reader';
import { useDocument } from '../features/reader/useDocument';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import '../features/catalog/catalog.css';

function File({ of: p }: { of: PublicationDetail }) {
  const { t } = useI18n();
  const { state, again } = useDocument(`/api/v1/publications/${encodeURIComponent(p.slug)}/pdf`);
  if (state.is === 'busy') return <div className="reader-wait skeleton" role="status" aria-label={t('reader.opening')} />;
  if (state.is === 'missing') return <Pending>{t('reader.none')}</Pending>;
  if (state.is === 'error') return <ErrorBlock onRetry={again} />;
  return <Reader doc={state.doc} title={p.title} />;
}

/** «Oxu»: the full text of a book or an article on the site itself. */
export function ReaderPage() {
  const { t } = useI18n();
  const { slug = '' } = useParams();
  const q = useQuery(queries.publication(slug));
  return (
    <DetailState query={q}>
      {(p) => (
        <article>
          <PageHead crumbs={[{ label: t('library.title'), to: paths.library() }, { label: p.title, to: paths.publication(p.slug) }, { label: t('reader.read') }]} eyebrow={t('reader.read')} title={p.title} head={{ description: describe(p.title, p.authors.join(', '), t('reader.read')), noindex: true }}>
            <p className="phead-lead">{[p.authors.join(', '), p.year].filter(Boolean).join(' · ')}</p>
            {p.pdf?.download && <div className="phead-actions"><DownloadLink of={p} /></div>}
          </PageHead>
          <div className="wrap reader-page">
            {p.pdf ? <File of={p} /> : <Pending>{t('reader.none')}</Pending>}
            <p><Link className="btn light" to={paths.publication(p.slug)}>{t('reader.back')}</Link></p>
          </div>
        </article>
      )}
    </DetailState>
  );
}
