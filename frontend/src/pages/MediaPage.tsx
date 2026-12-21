import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { Link, useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { RightsBadge, SampleBadge, StatusBadge } from '../components/ui/Badges';
import { DetailState } from '../components/ui/DetailState';
import { PageHead } from '../components/ui/PageHead';
import { PlayerStub } from '../components/ui/PlayerStub';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import { formatDate } from '../lib/format';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

// Media record. Playback (and any file link) arrives in M3.5 together with
// the rights allow-list; until then only metadata and a player stub.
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
              {m.isSample && <SampleBadge />}
            </div>
            {m.kind !== 'image' && (
              <div className="phead-player">
                <PlayerStub title={m.title} subtitle={m.ashiqs.map((a) => a.displayName).join(', ') || undefined} durationSec={m.durationSec} />
              </div>
            )}
          </PageHead>
          <div className="wrap prof">
            <div className="prof-main">
              <h2>{t('media.transcript')}</h2>
              {m.transcript ? <div className="prose">{m.transcript}</div> : <p className="muted">{t('media.transcriptPending')}</p>}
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
              </dl>
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
