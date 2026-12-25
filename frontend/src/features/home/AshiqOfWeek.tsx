import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AshiqOfWeek as Week } from '../../api/types';
import { paths } from '../../app/paths';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Play } from '../../components/ui/icons';
import { Medallion } from '../../components/ui/Medallion';
import { useI18n } from '../../i18n/context';

const AudioPlayer = lazy(() => import('../player/AudioPlayer').then((m) => ({ default: m.AudioPlayer })));

/** «Həftənin aşığı» (Ganjali 25.12): the server chooses a new ashiq every
 * Monday; without one the page has no such block. */
export function AshiqOfWeek({ week, id = 'home-asiq' }: { week: Week; id?: string }) {
  const { t } = useI18n();
  const [listening, setListening] = useState(false);
  const { ashiq, poem, hava, recording } = week;
  const audio = recording?.files?.audio;
  const years = ashiq.birthYear || ashiq.deathYear ? `${String(ashiq.birthYear ?? '?')}–${ashiq.deathYear ? String(ashiq.deathYear) : ''}` : ashiq.period;
  const line = [years, ashiq.places[0]?.name].filter(Boolean).join(' · ');
  return (
    <section className="blk" aria-labelledby={id}>
      <div className={poem ? 'wrap week' : 'wrap week week--short'}>
        <Medallion image={ashiq.image} letter={ashiq.glyph} tone="teal" sizes="(max-width: 700px) 60vw, 280px" />
        <div className="week-who">
          <p className="eyebrow">{t('home.week.eyebrow')}</p>
          <h2 id={id}><Link to={paths.ashiq(ashiq.slug)}>{ashiq.displayName}</Link></h2>
          {line && <p className="week-line">{line}</p>}
          {week.bio && <p>{week.bio}</p>}
          <p>
            <Link className="link" to={paths.ashiq(ashiq.slug)} aria-label={`${t('home.week.more')}: ${ashiq.displayName}`}>
              {t('home.week.more')}<Icon of={ArrowRight} size={16} side="after" />
            </Link>
          </p>
          {hava && (
            <div className="week-hava">
              <p>
                <small>{t('home.week.hava')}</small>
                <Link to={paths.hava(hava.slug)}>{hava.name}</Link>
              </p>
              {audio && !listening && (
                <button type="button" className="btn" aria-label={`${t('home.disc.play')}: ${hava.name}`} onClick={() => { setListening(true); }}>
                  <Icon of={Play} solid size={16} side="before" />{t('home.disc.play')}
                </button>
              )}
              {audio && listening && (
                <div className="dark-player">
                  <Suspense fallback={<p role="status">{t('page.loading')}</p>}>
                    <AudioPlayer title={hava.name} subtitle={recording.title} audio={audio} autoPlay />
                  </Suspense>
                </div>
              )}
            </div>
          )}
        </div>
        {poem && (
          <div className="week-poem">
            <h3><Link to={paths.poem(poem.slug)}>{poem.title}</Link></h3>
            <p className="verse" lang="az">{poem.text}</p>
            <p className="week-links">
              {!poem.whole && <Link className="link" to={paths.poem(poem.slug)}>{t('home.week.whole')}<Icon of={ArrowRight} size={16} side="after" /></Link>}
              <Link className="link" to={paths.poems({ author: ashiq.slug })}>{t('home.week.poems')}<Icon of={ArrowRight} size={16} side="after" /></Link>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
