import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useSite } from '../../api/site';
import { Music, Volume2, VolumeX, X } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';
import { SAZ, WHOLE, type PartKey, type WholeView } from './parts';
import { COURSES, fretOfKey, PLACEHOLDER, type Course } from './sound';
import type { Stage } from './stage';
import { Studio, Tool, type StudioProps } from './Studio';
import { usePlay } from './usePlay';

const VIEWS: Record<'front' | 'side' | 'back' | 'neck' | 'bowl', WholeView> = {
  front: { ...WHOLE, side: 0, above: 0 },
  side: { ...WHOLE, side: 1.45, above: 0.02 },
  back: { ...WHOLE, side: Math.PI, above: 0.02 },
  neck: { look: [0, 5.8, 0], far: 7.5, side: 0.35, above: 0.1 },
  bowl: { look: [0, 1.8, 0], far: 8.5, side: -0.3, above: 0.1 },
};
/** The strings whole, near and from the front: this is how it is played. */
const PLAYED: WholeView = { look: [0, 3.9, 0], far: 15.5, side: 0, above: 0.03 };
const SHOWN_FRETS = 19;
const STRINGS = ['saz.string1', 'saz.string2', 'saz.string3'] as const;

/** The 3D saz, which can be played as well (EM 24.12). */
export function SazStudio(props: StudioProps<PartKey>) {
  const { t } = useI18n();
  const stage = useRef<Stage<PartKey> | null>(null);
  const [hint, setHint] = useState(true);
  const site = useSite();
  const ring = useCallback((c: Course, f: number) => stage.current?.ring(c, f), []);
  const play = usePlay(site?.saz ?? PLACEHOLDER, ring);

  useEffect(() => { stage.current?.play(play.on); }, [play.on]);

  const togglePlay = async (look: (at: WholeView) => void) => {
    if (play.on) {
      play.stop();
      return;
    }
    await play.start();
    look(PLAYED);
  };

  // Notes are played from anywhere in the studio.
  const onPlayKey = (e: KeyboardEvent) => {
    if (!play.on || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const fret = fretOfKey(e.code);
    if (fret !== null) {
      play.setFret(fret);
      play.pluck(0, fret);
    } else if (e.code === 'Space') play.strum();
    else return;
    e.preventDefault();
  };
  const onPlayKeyUp = (e: KeyboardEvent) => {
    if (play.on && fretOfKey(e.code) === play.fret) play.setFret(0);
    // Space would press the button that has the focus as well.
    if (play.on && e.code === 'Space') e.preventDefault();
  };

  const fretName = (f: number) => (f === 0 ? t('saz.open') : t('saz.fret').replace('{n}', String(f)));

  return (
    <Studio
      {...props}
      setup={SAZ}
      label={t('home.saz.3d.label')}
      names={{ studio: t('saz.studio'), view: t('saz.view'), turnPhone: t('saz.turnPhone') }}
      views={(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((k) => ({ label: t(`saz.view.${k}`), at: VIEWS[k] }))}
      className={play.on ? ' playing' : ''}
      onStage={(s) => { stage.current = s; }}
      onPluck={(c, f) => { play.pluck(c, f ?? (c === 0 ? play.fret : 0)); }}
      onKeyDown={onPlayKey}
      onKeyUp={onPlayKeyUp}
      mode={{ label: t(play.on ? 'saz.playOff' : 'saz.play'), of: Music, on: play.on, busy: play.state === 'loading', toggle: (look) => void togglePlay(look) }}
      alert={play.state === 'failed' && <p role="alert">{t('saz.noSound')}</p>}
    >
      {play.on && (
        <section className="saz-play" aria-label={t('saz.play')}>
          {hint && (
            <div className="saz-hint">
              <p>{t('saz.hint')}</p>
              <Tool label={t('saz.hintClose')} of={X} onClick={() => { setHint(false); }} />
            </div>
          )}
          <div className="saz-views" role="group" aria-label={t('saz.tuning')}>
            <b>{t('saz.tuning')}</b>
            {play.tunings.map((x, i) => (
              <button key={x.name} type="button" className={i === play.tuning ? 'chip on' : 'chip'} aria-pressed={i === play.tuning} onClick={() => { play.setTuning(i); }}>{x.name}</button>
            ))}
          </div>
          {play.now && !play.now.confirmed && <p className="saz-note">{t('saz.unconfirmed')}</p>}
          <div className="saz-views" role="group" aria-label={t('saz.strings')}>
            {COURSES.map((c) => (
              <button key={c} type="button" className="chip saz-string" onClick={() => { play.pluck(c, c === 0 ? play.fret : 0); }}>{t(STRINGS[c])}</button>
            ))}
            <button type="button" className="btn gold sm" onClick={play.strum}>{t('saz.strum')}</button>
          </div>
          <div className="saz-frets" role="group" aria-label={t('saz.frets')}>
            {Array.from({ length: SHOWN_FRETS + 1 }, (_, f) => (
              <button key={f} type="button" aria-pressed={f === play.fret} aria-label={f === 0 ? `0: ${fretName(0)}` : fretName(f)} onClick={() => { play.setFret(f); play.pluck(0, f); }}>{f}</button>
            ))}
          </div>
          <div className="saz-volume">
            <Tool label={t('saz.mute')} of={play.muted ? VolumeX : Volume2} pressed={play.muted} onClick={() => { play.level(play.volume, !play.muted); }} />
            <input type="range" min={0} max={1} step={0.05} value={play.volume} aria-label={t('saz.volume')} onChange={(e) => { play.level(Number(e.target.value), false); }} />
          </div>
        </section>
      )}
      <p className="sr-only" role="status">{play.on && play.note ? `${t(STRINGS[play.note.course])}, ${fretName(play.note.fret)}, ${play.note.name}` : ''}</p>
    </Studio>
  );
}
