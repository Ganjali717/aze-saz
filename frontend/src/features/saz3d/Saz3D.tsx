import { useEffect, useRef } from 'react';
import type { InstrumentPart } from '../../api/types';
import { useI18n } from '../../i18n/context';
import { isPart, PARTS, type PartKey } from './parts';
import type { Saz } from './model';
import { openStage, type Stage } from './stage';

/** Standing still: asked of the system or of the vision mode of the site. */
const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('v-still');

/** The 3D saz in place of the picture. This file and three.js load only after
 * «3D-də bax». */
export function Saz3D({ saz, parts, selected, asked, onSelect, onFail }: { /** Read beforehand (loadSaz), so that the picture stays till it is here. */ saz: Saz; parts: InstrumentPart[]; selected: number; /** How many times a part was chosen: the same one again counts. */ asked: number; onSelect: (i: number) => void; onFail: () => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const marks = useRef<Partial<Record<PartKey, HTMLButtonElement | null>>>({});
  const stage = useRef<Stage | null>(null);
  const seen = useRef(asked);
  const act = useRef({ parts, onSelect, onFail });
  useEffect(() => { act.current = { parts, onSelect, onFail }; });

  const key = parts[selected]?.key ?? '';

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // A token may hold any CSS colour; the browser turns it into rgb().
    const colour = (token: string) => {
      el.style.color = `var(${token})`;
      return getComputedStyle(el).color;
    };
    try {
      stage.current = openStage(el, saz, {
        light: { wood: colour('--gold'), small: colour('--pom') },
        still: isStill(),
        onPick: (part) => {
          const i = act.current.parts.findIndex((p) => p.key === part);
          if (i >= 0) act.current.onSelect(i);
        },
        onMarks: (at) => {
          for (const k of PARTS) {
            const m = marks.current[k];
            if (m) {
              m.style.left = `${String(at[k].x)}%`;
              m.style.top = `${String(at[k].y)}%`;
              m.style.visibility = at[k].seen ? 'visible' : 'hidden';
            }
          }
        },
        onLost: () => { act.current.onFail(); },
      });
    } catch {
      act.current.onFail();
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, [saz]);

  useEffect(() => {
    // The whole saz first; the camera goes to a part once one is chosen.
    stage.current?.show(isPart(key) ? key : null, asked !== seen.current);
    seen.current = asked;
  }, [key, asked]);

  return (
    <div className="saz3d">
      <canvas ref={canvas} role="img" aria-label={`${t('home.saz.3d.label')}: ${parts[selected]?.name ?? ''}`} />
      {parts.map(
        (p, i) =>
          isPart(p.key) && (
            // The list beside is the way for the keyboard, as with the picture.
            <button
              key={p.key}
              ref={(el) => { marks.current[p.key as PartKey] = el; }}
              type="button"
              tabIndex={-1}
              aria-label={`${String(i + 1)}. ${p.name}`}
              className={i === selected ? 'hs on' : 'hs'}
              onClick={() => { onSelect(i); }}
            >
              {i + 1}
            </button>
          ),
      )}
    </div>
  );
}
