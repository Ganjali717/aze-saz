import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../components/ui/Badges';
import { commas } from '../components/ui/commas';
import { FactsCard } from '../components/ui/Facts';
import { DetailState } from '../components/ui/DetailState';
import { PageHead } from '../components/ui/PageHead';
import { LinkCard } from '../components/ui/LinkCard';
import { Part } from '../components/ui/Part';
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
          <div className="wrap profile-body prof">
            <div className="prof-main">
              {m.files?.video && <VideoPlayer title={m.title} video={m.files.video} />}
              {m.youtube && <YouTubePlayer title={m.title} video={m.youtube} poster={m.files?.youtubePoster} audio={m.kind === 'audio'} />}
              {(m.transcript || (m.kind !== 'image' && m.kind !== 'document')) && (
                <Part id="metn" title={t('media.transcript')}>
                  {m.transcript ? <div className="prose">{m.transcript}</div> : <Pending>{t('media.transcriptPending')}</Pending>}
                </Part>
              )}
              {m.havas.length + m.ashiqs.length > 0 && (
                <Part id="elaqeli" title={t('media.related')}>
                  <div className="grid g3">
                    {m.havas.map((h) => <LinkCard key={h.slug} kind={t('hava.one')} title={h.name} to={paths.hava(h.slug)} />)}
                    {m.ashiqs.map((a) => <LinkCard key={a.slug} kind={t('ashiq.one')} title={a.displayName} to={paths.ashiq(a.slug)} />)}
                  </div>
                </Part>
              )}
            </div>
            <aside className="prof-side" aria-label={t('profile.facts')}>
              <FactsCard
                title={t('media.facts')}
                facts={[
                  [t('library.type'), taxonomy('media_type', m.type)],
                  [t('media.kind'), option('mediaKinds', m.kind)],
                  [t('media.recordedAt'), formatDate(m.recordedAt, lang)],
                  [t('media.participants'), commas(m.ashiqs.map((a) => ({ key: a.slug, node: <Link to={paths.ashiq(a.slug)}>{a.displayName}</Link> })))],
                  [t('nav.havas'), commas(m.havas.map((h) => ({ key: h.slug, node: <Link to={paths.hava(h.slug)}>{h.name}</Link> })))],
                  [t('library.rights'), option('rights', m.rights)],
                  [t('media.license'), m.license && (m.licenseUrl ? <a href={m.licenseUrl} rel="license noopener noreferrer" target="_blank">{m.license}</a> : m.license)],
                  [t('media.author'), m.author],
                  [
                    t('media.source'),
                    m.sourceUrl && (
                      <a className="media-credit" href={m.sourceUrl} rel="noopener noreferrer" target="_blank">
                        {m.sourceUrl.replace(/^https?:\/\//, '')}
                      </a>
                    ),
                  ],
                ]}
              />
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
