import { PagePicture } from '../../components/ui/Picture';
import { Link } from 'react-router-dom';
import type { HavaDetail } from '../../api/types';
import { paths } from '../../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../../components/ui/Badges';
import { PageHead } from '../../components/ui/PageHead';
import type { MediaCard } from '../../api/types';
import { HeaderPlayer } from '../player/MediaPlayer';
import { useSubList } from '../catalog/api';
import { inLang } from '../../i18n/address';
import { useI18n } from '../../i18n/context';
import { absoluteUrl, describe } from '../../lib/head';
import { useOldTab } from '../../lib/useOldTab';
import { HavaFacts, HavaParts } from './HavaParts';
import { Icon } from '../../components/ui/Icon';
import { ArrowLeft, ArrowRight } from '../../components/ui/icons';
import { useTerm } from '../../lib/terms';

// The page of a hava (mockup S04): the player in the head, then what there
// is of it, and the passport in the right column.
export function HavaPassport({ hava }: { hava: HavaDetail }) {
  const term = useTerm();
  const { t, lang } = useI18n();
  useOldTab(true);
  const c = hava.counts;
  const performers = hava.ashiqs.map((a) => a.displayName).join(', ');
  // The header plays the first playable recording (M3.5).
  const recordings = useSubList<MediaCard>(`/havas/${hava.slug}/recordings`, c.recordings > 0);
  const creators = hava.ashiqs.filter((a) => a.relation === 'created');
  // schema.org MusicComposition; composer only for a recorded `created` link.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'MusicComposition',
    name: hava.name,
    ...(hava.altNames.length > 0 && { alternateName: hava.altNames }),
    genre: t('havas.eyebrow'),
    ...(creators.length > 0 && { composer: creators.map((a) => ({ '@type': 'Person', name: a.displayName, url: absoluteUrl(inLang(lang, paths.ashiq(a.slug))) })) }),
    ...(hava.description && { description: hava.description }),
    url: absoluteUrl(inLang(lang, paths.hava(hava.slug))),
  };
  return (
    <article>
      <PageHead crumbs={[{ label: t('nav.havas'), to: paths.havas() }, { label: hava.name }]} eyebrow={term(hava.group) || t('nav.havas')}
        title={hava.name}
        head={{ description: describe(t('havas.eyebrow'), term(hava.group), performers), jsonLd }}
      >
        <div className="phead-badges">
          <StatusBadge status={hava.sourceStatus} />
          <RightsBadge rights={hava.rights} />
          <Marks of={hava} />
        </div>
        <div className="phead-player">
          {c.recordings > 0 ? (
            <HeaderPlayer title={`${hava.name} — ${t('home.how.sample')}`} subtitle={performers || undefined} durationSec={hava.durationSec} recordings={recordings.data?.items} />
          ) : (
            // No recording yet: an honest empty state, not a disabled player
            // that promises one (EM 23.12).
            <div className="phead-empty" role="note">
              <p>{t('hava.noRecording')}</p>
              <Link className="btn light" to={paths.about('teqdim')}>
                {t('top.submit')}
              </Link>
            </div>
          )}
        </div>
      </PageHead>
      <div className="wrap profile-body">
        <div className="prof">
          <div className="prof-main">
            <PagePicture of={hava.image} />
            <HavaParts hava={hava} />
          </div>
          <aside className="prof-side" aria-label={t('profile.facts')}>
            <HavaFacts hava={hava} title={t('hava.tab.passport')} />
            <p className="side-note">
              {t('hava.another')} <Link to={paths.about('teqdim')}>{t('hava.send')}</Link>
            </p>
          </aside>
        </div>
        <nav className="prevnext" aria-label={t('hava.prevNext')}>
          {hava.prev ? (
            <Link to={paths.hava(hava.prev.slug)} rel="prev">
              <Icon of={ArrowLeft} size={16} side="before" />{hava.prev.name}
            </Link>
          ) : (
            <span />
          )}
          {hava.next && (
            <Link to={paths.hava(hava.next.slug)} rel="next">
              {hava.next.name}<Icon of={ArrowRight} size={16} side="after" />
            </Link>
          )}
        </nav>
      </div>
    </article>
  );
}
