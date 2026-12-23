import { PagePicture } from '../../components/ui/Picture';
import { Link } from 'react-router-dom';
import type { HavaDetail } from '../../api/types';
import { paths } from '../../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../../components/ui/Badges';
import { PageHead } from '../../components/ui/PageHead';
import type { MediaCard } from '../../api/types';
import { HeaderPlayer } from '../player/MediaPlayer';
import { useSubList } from '../catalog/api';
import { Tabs } from '../../components/ui/Tabs';
import { useI18n } from '../../i18n/context';
import { absoluteUrl, describe } from '../../lib/head';
import { useTabParam } from '../../lib/useTabParam';
import { HavaTabContent, type HavaTab } from './HavaTabs';

const TAB_IDS: HavaTab[] = ['pasport', 'ifalar', 'not', 'seirler', 'nesrler', 'menbeler'];

// Hava passport: player (first playable recording, M3.5), passport fields and related
// recordings, notations, poems, publications and sources in tabs.
export function HavaPassport({ hava }: { hava: HavaDetail }) {
  const { t } = useI18n();
  const [tab, selectTab] = useTabParam(TAB_IDS);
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
    ...(creators.length > 0 && { composer: creators.map((a) => ({ '@type': 'Person', name: a.displayName, url: absoluteUrl(paths.ashiq(a.slug)) })) }),
    ...(hava.description && { description: hava.description }),
    url: absoluteUrl(paths.hava(hava.slug)),
  };
  return (
    <article>
      <PageHead crumbs={[{ label: t('nav.havas'), to: paths.havas() }, { label: hava.name }]} eyebrow={hava.group || t('nav.havas')}
        title={hava.name}
        head={{ description: describe(t('havas.eyebrow'), hava.group, performers), jsonLd }}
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
      <div className="wrap section-pad--top">
              <PagePicture of={hava.image} />
        <Tabs
          tabs={[
            { id: 'pasport', label: t('hava.tab.passport') },
            { id: 'ifalar', label: t('hava.tab.recordings'), count: c.recordings },
            { id: 'not', label: t('nav.havas.notations'), count: c.notations },
            { id: 'seirler', label: t('nav.poems'), count: c.poems },
            { id: 'nesrler', label: t('profile.tab.publications'), count: c.publications },
            { id: 'menbeler', label: t('profile.tab.sources'), count: c.sources },
          ]}
          selected={tab}
          label={t('hava.tabsLabel')}
          onSelect={selectTab}
        >
          <HavaTabContent tab={tab} hava={hava} />
        </Tabs>
        <nav className="prevnext" aria-label={t('hava.prevNext')}>
          {hava.prev ? (
            <Link to={paths.hava(hava.prev.slug)} rel="prev">
              ← {hava.prev.name}
            </Link>
          ) : (
            <span />
          )}
          {hava.next && (
            <Link to={paths.hava(hava.next.slug)} rel="next">
              {hava.next.name} →
            </Link>
          )}
        </nav>
      </div>
    </article>
  );
}
