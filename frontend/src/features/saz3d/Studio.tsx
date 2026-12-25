import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../../components/ui/Icon';
import { Maximize, Minimize, Moon, PanelRight, Rotate3d, RotateCcw, RotateCw, Smartphone, Sun, ZoomIn, ZoomOut } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';
import { useFull } from '../../lib/useFull';
import { Model3D, type Model3DProps } from './Model3D';
import type { WholeView } from './parts';
import type { Stage } from './stage';
import './studio.css';

const TURN = 0.35;
const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('v-still');

/** What a page gives to the studio of any instrument. */
export type StudioProps<K extends string> = Pick<Model3DProps<K>, 'model' | 'parts' | 'selected' | 'asked' | 'onSelect' | 'onFail'> & {
  onBack: () => void;
  /** The list of the parts and the card, for the panel of the full screen. */
  panel: ReactNode;
};

/** What its own studio adds: its words, its views and, for the saz, playing. */
interface Own<K extends string> extends Pick<Model3DProps<K>, 'setup' | 'label' | 'onPluck'> {
  names: { studio: string; view: string; turnPhone?: string };
  views: { label: string; at: WholeView }[];
  className?: string;
  onStage?: (stage: Stage<K> | null) => void;
  /** The mode of its own, before those that every model has. */
  mode?: { label: string; of: ComponentProps<typeof Icon>['of']; on: boolean; busy: boolean; toggle: (look: (at: WholeView) => void) => void };
  alert?: ReactNode;
  children?: ReactNode;
  onKeyDown?: (e: KeyboardEvent) => void;
  onKeyUp?: (e: KeyboardEvent) => void;
}

export function Tool({ label, of, pressed, onClick }: { label: string; of: ComponentProps<typeof Icon>['of']; pressed?: boolean; onClick: () => void }) {
  return <button type="button" className="saz-tool" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}><Icon of={of} /></button>;
}

/** An instrument in 3D: look at it from every side, fill the screen with it
 * (EM 24.12). Loads after «3D-də bax» together with the model. */
export function Studio<K extends string>({ model, setup, label, names, views, parts, selected, asked, onSelect, onFail, onBack, onPluck, onStage, panel, className = '', mode, alert, children, onKeyDown, onKeyUp }: StudioProps<K> & Own<K>) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage<K> | null>(null);
  const { full, enter, leave } = useFull(box);
  const [side, setSide] = useState(true);
  const [spin, setSpin] = useState(false);
  const [evening, setEvening] = useState(false);
  const still = isStill();

  useEffect(() => { stage.current?.free(full !== false); }, [full]);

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
  return (
    <div ref={box} className={`saz-studio${full ? ` full ${full}` : ''}${evening ? ' evening' : ''}${className}${full && side ? ' with-side' : ''}`} role={full ? 'dialog' : 'group'} aria-label={names.studio} onKeyDown={onKeyDown} onKeyUp={onKeyUp}>
      {/* The keys turn the model; the hand on it does the same. */}
      <div className="saz-view" role="group" aria-label={names.view} aria-describedby="saz-keys" tabIndex={0} onKeyDown={onViewKey}>
        <Model3D model={model} setup={setup} label={label} parts={parts} selected={selected} asked={asked} onSelect={onSelect} onFail={onFail} onStage={(s) => { stage.current = s; onStage?.(s); }} onPluck={onPluck} />
        <p id="saz-keys" className="sr-only">{t('saz.keys')}</p>
        <div className="saz-tools" role="group" aria-label={t('saz.move')}>
          <Tool label={t('saz.nearer')} of={ZoomIn} onClick={() => stage.current?.zoom(0.78)} />
          <Tool label={t('saz.farther')} of={ZoomOut} onClick={() => stage.current?.zoom(1.28)} />
          <Tool label={t('saz.left')} of={RotateCcw} onClick={() => stage.current?.turn(-TURN, 0)} />
          <Tool label={t('saz.right')} of={RotateCw} onClick={() => stage.current?.turn(TURN, 0)} />
        </div>
      </div>

      <div className="saz-bar">
        {full && names.turnPhone && <p className="saz-turn"><Icon of={Smartphone} size={16} side="before" />{names.turnPhone}</p>}
        <div className="saz-views" role="group" aria-label={t('saz.views')}>
          {views.map((v) => (
            <button key={v.label} type="button" className="chip" onClick={() => { look(v.at); }}>{v.label}</button>
          ))}
          <button type="button" className="chip" onClick={() => { look(setup.whole); }}>{t('saz.reset')}</button>
        </div>
        <div className="saz-views" role="group" aria-label={t('saz.modes')}>
          {mode && <button type="button" className="btn sm" aria-pressed={mode.on} disabled={mode.busy} onClick={() => { mode.toggle(look); }}><Icon of={mode.of} size={16} />{mode.label}</button>}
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
        {alert}
      </div>

      {children}
      {full && side && <aside className="saz-side" aria-label={t('saz.panel')}>{panel}</aside>}
    </div>
  );
}
