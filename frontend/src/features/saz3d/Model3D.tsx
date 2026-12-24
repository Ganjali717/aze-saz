import { useEffect, useRef } from 'react';
import type { Model } from './model';
import type { Setup } from './parts';
import type { Course } from './sound';
import { openStage, type Stage } from './stage';

/** Standing still: asked of the system or of the vision mode of the site. */
const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('v-still');

export interface Model3DProps<K extends string> {
  /** Read beforehand, so that the picture stays till it is here. */
  model: Model<K>;
  setup: Setup<K>;
  /** What the model shows, for those who do not see it. */
  label: string;
  parts: { key: string; name: string }[];
  selected: number;
  /** How many times a part was chosen: the same one again counts. */
  asked: number;
  onSelect: (i: number) => void;
  onFail: () => void;
  /** The stage once it is open, and null when it closes. */
  onStage?: (stage: Stage<K> | null) => void;
  onPluck?: (course: Course, fret: number | null) => void;
}

/** A 3D model in place of its picture: the saz, the dress of the ashiq. This
 * file and three.js load only after «3D-də bax». */
export function Model3D<K extends string>({ model, setup, label, parts, selected, asked, onSelect, onFail, onStage, onPluck }: Model3DProps<K>) {
  const isPart = (key: string): key is K => (setup.parts as readonly string[]).includes(key);
  const canvas = useRef<HTMLCanvasElement>(null);
  const marks = useRef<Partial<Record<K, HTMLButtonElement | null>>>({});
  const stage = useRef<Stage<K> | null>(null);
  const seen = useRef(asked);
  const act = useRef({ parts, onSelect, onFail, onStage, onPluck });
  useEffect(() => { act.current = { parts, onSelect, onFail, onStage, onPluck }; });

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
      stage.current = openStage(el, model, {
        setup,
        light: { large: colour('--gold'), small: colour('--pom') },
        still: isStill(),
        onPick: (part) => {
          const i = act.current.parts.findIndex((p) => p.key === part);
          if (i >= 0) act.current.onSelect(i);
        },
        onMarks: (at) => {
          for (const k of setup.parts) {
            const m = marks.current[k];
            if (m) {
              m.style.left = `${String(at[k].x)}%`;
              m.style.top = `${String(at[k].y)}%`;
              m.style.visibility = at[k].seen ? 'visible' : 'hidden';
            }
          }
        },
        onPluck: act.current.onPluck ? (course, fret) => { act.current.onPluck?.(course, fret); } : undefined,
        onLost: () => { act.current.onFail(); },
      });
      act.current.onStage?.(stage.current);
    } catch {
      act.current.onFail();
    }
    return () => {
      act.current.onStage?.(null);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [model, setup]);

  useEffect(() => {
    // The whole model first; the camera goes to a part once one is chosen.
    stage.current?.show((setup.parts as readonly string[]).includes(key) ? (key as K) : null, asked !== seen.current);
    seen.current = asked;
  }, [key, asked, setup]);

  return (
    <div className="saz3d">
      <canvas ref={canvas} role="img" aria-label={`${label}: ${parts[selected]?.name ?? ''}`} />
      {parts.map(
        (p, i) =>
          isPart(p.key) && (
            // The list beside is the way for the keyboard, as with the picture.
            <button
              key={p.key}
              ref={(el) => { marks.current[p.key as K] = el; }}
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
