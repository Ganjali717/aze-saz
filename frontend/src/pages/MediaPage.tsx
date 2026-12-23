import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { Link, useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../components/ui/Badges';
import { DetailState } from '../components/ui/DetailState';
import { PageHead } from '../components/ui/PageHead';
import { PlayerStub } from '../components/ui/PlayerStub';
import { AudioPlayer } from '../features/player/AudioPlayer';
import { VideoPlayer } from '../features/player/VideoPlayer';
import { YouTubePlayer } from '../features/player/YouTubePlayer';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import { formatDate } from '../lib/format';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';
import { Pending } from '../components/ui/Pending';

// Media record. The API returns playable files only for open and
// portal_only material (M3.5); restricted material keeps the stub.
export function MediaPage() {
  const { t, lang } = useI18n();
  const { taxonomy, option } = useLabels();
  const { slug = '' } = useParams();
  const q = useQuery(queries.media(slug));
  return (
    <DetailState query={q}>
      {(m) => (
        <article>
          <PageHead crumbs={[{ label: t('nav.archive.media'), to: paths.media() }, { label: m.title }]} eyebrow={taxonomy('media_type', m.type)} title={m.title} head={{ description: describe(taxonomy('media_type', m.type), option('mediaKinds', m.kind), m.ashiqs.map((a) => a.displayName).join(', ')) }}>
            <div className="phead-badges">
              <StatusBadge status={m.sourceStatus} />
              <RightsBadge rights={m.rights} />
              <Marks of={m} />
            </div>
            {m.kind !== 'image' && m.kind !== 'document' && !m.files?.video && !m.youtube && (
              <div className="phead-player">
                {m.files?.audio ? (
                  <AudioPlayer title={m.title} subtitle={m.ashiqs.map((a) => a.displayName).join(', ') || undefined} audio={m.files.audio} />
                ) : (
                  <PlayerStub title={m.title} subtitle={m.ashiqs.map((a) => a.displayName).join(', ') || undefined} durationSec={m.durationSec} />
                )}
              </div>
            )}
          </PageHead>
          <div className="wrap prof">
            <div className="prof-main">
              {m.files?.video && <VideoPlayer title={m.title} video={m.files.video} />}
              {m.youtube && <YouTubePlayer title={m.title} video={m.youtube} poster={m.files?.youtubePoster} audio={m.kind === 'audio'} />}
              <h2>{t('media.transcript')}</h2>
              {m.transcript ? <div className="prose">{m.transcript}</div> : <Pending>{t('media.transcriptPending')}</Pending>}
            </div>
            <aside className="prof-side" aria-label={t('profile.facts')}>
              <dl className="kv">
                <dt>{t('library.type')}</dt>
                <dd>{taxonomy('media_type', m.type)}</dd>
                <dt>{t('media.kind')}</dt>
                <dd>{option('mediaKinds', m.kind)}</dd>
                <dt>{t('media.recordedAt')}</dt>
                <dd>{formatDate(m.recordedAt, lang) ?? t('profile.yearsUnknown')}</dd>
                <dt>{t('media.participants')}</dt>
                <dd>
                  {m.ashiqs.length === 0
                    ? '—'
                    : m.ashiqs.map((a, i) => (
                        <Fragment key={a.slug}>
                          {i > 0 && ', '}
                          <Link to={paths.ashiq(a.slug)}>{a.displayName}</Link>
                        </Fragment>
                      ))}
                </dd>
                <dt>{t('nav.havas')}</dt>
                <dd>
                  {m.havas.length === 0
                    ? '—'
                    : m.havas.map((h, i) => (
                        <Fragment key={h.slug}>
                          {i > 0 && ', '}
                          <Link to={paths.hava(h.slug)}>{h.name}</Link>
                        </Fragment>
                      ))}
                </dd>
                <dt>{t('library.rights')}</dt>
                <dd>{option('rights', m.rights)}</dd>
                {m.license && (
                  <>
                    <dt>{t('media.license')}</dt>
                    <dd>{m.licenseUrl ? <a href={m.licenseUrl} rel="license noopener noreferrer" target="_blank">{m.license}</a> : m.license}</dd>
                  </>
                )}
                {m.author && (
                  <>
                    <dt>{t('media.author')}</dt>
                    <dd>{m.author}</dd>
                  </>
                )}
                {m.sourceUrl && (
                  <>
                    <dt>{t('media.source')}</dt>
                    <dd className="media-credit">
                      <a href={m.sourceUrl} rel="noopener noreferrer" target="_blank">
                        {m.sourceUrl.replace(/^https?:\/\//, '')}
                      </a>
                    </dd>
                  </>
                )}
              </dl>
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
