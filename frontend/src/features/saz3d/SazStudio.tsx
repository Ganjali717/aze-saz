import { useCallback, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { useSite } from '../../api/site';
import { Icon } from '../../components/ui/Icon';
import { Maximize, Minimize, Moon, Music, PanelRight, Rotate3d, RotateCcw, RotateCw, Smartphone, Sun, Volume2, VolumeX, X, ZoomIn, ZoomOut } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';
import type { Model } from './model';
import { Model3D } from './Model3D';
import { SAZ, WHOLE, type PartKey, type WholeView } from './parts';
import { COURSES, fretOfKey, PLACEHOLDER, type Course } from './sound';
import type { Stage } from './stage';
import { useFull } from './useFull';
import { usePlay } from './usePlay';
import './studio.css';

const VIEWS: Record<'front' | 'side' | 'back' | 'neck' | 'bowl', WholeView> = {
  front: { ...WHOLE, side: 0, above: 0 },
  side: { ...WHOLE, side: 1.45, above: 0.02 },
  back: { ...WHOLE, side: Math.PI, above: 0.02 },
  neck: { look: [0, 5.8, 0], far: 7.5, side: 0.35, above: 0.1 },
  bowl: { look: [0, 1.8, 0], far: 8.5, side: -0.3, above: 0.1 },
};
/** The strings whole, near and from the front: this is how it is played. */
const PLAYED: WholeView = { look: [0, 3.9, 0], far: 15.5, side: 0, above: 0.03 };
const TURN = 0.35;
const SHOWN_FRETS = 19;

const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('v-still');

interface Props {
  model: Model<PartKey>;
  parts: { key: string; name: string }[];
  selected: number;
  asked: number;
  onSelect: (i: number) => void;
  onFail: () => void;
  onBack: () => void;
  /** The list of the parts and the card, for the panel of the full screen. */
  panel: ReactNode;
}

function Tool({ label, of, pressed, onClick }: { label: string; of: ComponentProps<typeof Icon>['of']; pressed?: boolean; onClick: () => void }) {
  return <button type="button" className="saz-tool" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}><Icon of={of} /></button>;
}

/** The 3D saz: look at it from every side, fill the screen with it, play it
 * (EM 24.12). Loads after «3D-də bax» together with the model. */
const STRINGS = ['saz.string1', 'saz.string2', 'saz.string3'] as const;

export function SazStudio({ model, parts, selected, asked, onSelect, onFail, onBack, panel }: Props) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage<PartKey> | null>(null);
  const { full, enter, leave } = useFull(box);
  const [side, setSide] = useState(true);
  const [spin, setSpin] = useState(false);
  const [evening, setEvening] = useState(false);
  const [hint, setHint] = useState(true);
  const site = useSite();
  const ring = useCallback((c: Course, f: number) => stage.current?.ring(c, f), []);
  const play = usePlay(site?.saz ?? PLACEHOLDER, ring);
  const still = isStill();

  useEffect(() => { stage.current?.free(full !== false); }, [full]);
  useEffect(() => { stage.current?.play(play.on); }, [play.on]);

  const look = (v: WholeView) => {
    stage.current?.spin(false);
    setSpin(false);
    stage.current?.look(v);
  };
  const toggleSpin = () => {
    stage.current?.spin(!spin);
    setSpin(!spin);
  };
  const toggleLight = () => {
    stage.current?.light(!evening);
    setEvening(!evening);
  };
  const togglePlay = async () => {
    if (play.on) {
      play.stop();
      return;
    }
    await play.start();
    look(PLAYED);
  };

  const onViewKey = (e: KeyboardEvent) => {
    const s = stage.current;
    if (!s || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (step) {
      const [x = 0, y = 0] = step;
      if (e.shiftKey) s.slide(x * 0.6, y * 0.6);
      else s.turn(x * TURN, y * 0.2);
    } else if (e.key === '+' || e.key === '=') s.zoom(0.8);
    else if (e.key === '-') s.zoom(1.25);
    else return;
    e.preventDefault();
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
    <div ref={box} className={`saz-studio${full ? ` full ${full}` : ''}${evening ? ' evening' : ''}${play.on ? ' playing' : ''}${full && side ? ' with-side' : ''}`} role={full ? 'dialog' : 'group'} aria-label={t('saz.studio')} onKeyDown={onPlayKey} onKeyUp={onPlayKeyUp}>
      {/* The keys turn the model; the hand on it does the same. */}
      <div className="saz-view" role="group" aria-label={t('saz.view')} aria-describedby="saz-keys" tabIndex={0} onKeyDown={onViewKey}>
        <Model3D model={model} setup={SAZ} label={t('home.saz.3d.label')} parts={parts} selected={selected} asked={asked} onSelect={onSelect} onFail={onFail} onStage={(s) => { stage.current = s; }} onPluck={(c, f) => { play.pluck(c, f ?? (c === 0 ? play.fret : 0)); }} />
        <p id="saz-keys" className="sr-only">{t('saz.keys')}</p>
        <div className="saz-tools" role="group" aria-label={t('saz.move')}>
          <Tool label={t('saz.nearer')} of={ZoomIn} onClick={() => stage.current?.zoom(0.78)} />
          <Tool label={t('saz.farther')} of={ZoomOut} onClick={() => stage.current?.zoom(1.28)} />
          <Tool label={t('saz.left')} of={RotateCcw} onClick={() => stage.current?.turn(-TURN, 0)} />
          <Tool label={t('saz.right')} of={RotateCw} onClick={() => stage.current?.turn(TURN, 0)} />
        </div>
      </div>

      <div className="saz-bar">
        {full && <p className="saz-turn"><Icon of={Smartphone} size={16} side="before" />{t('saz.turnPhone')}</p>}
        <div className="saz-views" role="group" aria-label={t('saz.views')}>
          {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((k) => (
            <button key={k} type="button" className="chip" onClick={() => { look(VIEWS[k]); }}>{t(`saz.view.${k}`)}</button>
          ))}
          <button type="button" className="chip" onClick={() => { look(WHOLE); }}>{t('saz.reset')}</button>
        </div>
        <div className="saz-views" role="group" aria-label={t('saz.modes')}>
          <button type="button" className="btn sm" aria-pressed={play.on} disabled={play.state === 'loading'} onClick={() => void togglePlay()}><Icon of={Music} size={16} />{t(play.on ? 'saz.playOff' : 'saz.play')}</button>
          {!still && <button type="button" className={spin ? 'chip on' : 'chip'} aria-pressed={spin} onClick={toggleSpin}><Icon of={Rotate3d} size={16} />{t('saz.spin')}</button>}
          <button type="button" className={evening ? 'chip on' : 'chip'} aria-pressed={evening} onClick={toggleLight}><Icon of={evening ? Moon : Sun} size={16} />{t(evening ? 'saz.evening' : 'saz.day')}</button>
          {full && <button type="button" className={side ? 'chip on' : 'chip'} aria-pressed={side} onClick={() => { setSide(!side); }}><Icon of={PanelRight} size={16} />{t('saz.panel')}</button>}
          {full ? (
            <button type="button" className="chip" onClick={leave}><Icon of={Minimize} size={16} />{t('saz.close')}</button>
          ) : (
            <>
              <button type="button" className="chip" data-full onClick={() => void enter()}><Icon of={Maximize} size={16} />{t('saz.full')}</button>
              <button type="button" className="chip" onClick={onBack}>{t('home.saz.2d')}</button>
            </>
          )}
        </div>
        {play.state === 'failed' && <p role="alert">{t('saz.noSound')}</p>}
      </div>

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
              <button key={c} type="button" className="chip saz-string" onClick={() => { play.pluck(c, c === 0 ? play.fret : 0); }}>{t(STRINGS[c] ?? STRINGS[0])}</button>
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
      <p className="sr-only" role="status">{play.on && play.note ? `${t(STRINGS[play.note.course] ?? STRINGS[0])}, ${fretName(play.note.fret)}, ${play.note.name}` : ''}</p>
      {full && side && <aside className="saz-side" aria-label={t('saz.panel')}>{panel}</aside>}
    </div>
  );
}
