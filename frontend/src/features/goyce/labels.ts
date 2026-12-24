// Which names stand on the map now: none over another, none cut by the edge,
// and a point without room for its name waits for a closer look.
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** «over»: a name of an area (the lake, a rayon), without a point. */
export type Side = 'right' | 'left' | 'top' | 'bottom' | 'over';
export interface Label {
  id: string;
  /** The point on the map, px. */
  x: number;
  y: number;
  /** The size of the name, px. */
  w: number;
  h: number;
  area?: boolean;
}

const DOT = 10; // half of the point with its halo
const GAP = 3; // free space around every name
const SIDES: Side[] = ['right', 'left', 'top', 'bottom'];

const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The point and its name together. */
export function boxOf(l: Label, side: Side): Box {
  if (side === 'over') return { x: l.x - l.w / 2, y: l.y - l.h / 2, w: l.w, h: l.h };
  if (side === 'right') return { x: l.x - DOT, y: l.y - Math.max(DOT, l.h / 2), w: DOT * 2 + l.w, h: Math.max(DOT * 2, l.h) };
  if (side === 'left') return { x: l.x - DOT - l.w, y: l.y - Math.max(DOT, l.h / 2), w: DOT * 2 + l.w, h: Math.max(DOT * 2, l.h) };
  const w = Math.max(l.w, DOT * 2);
  return { x: l.x - w / 2, y: side === 'top' ? l.y - DOT - l.h : l.y - DOT, w, h: DOT * 2 + l.h };
}

/** `labels` by importance, first the most. `taken`: the lake's name, the card,
 * the buttons. */
export function arrange(labels: Label[], view: { w: number; h: number }, taken: Box[] = []): Map<string, Side> {
  const busy = [...taken];
  const out = new Map<string, Side>();
  for (const l of labels) {
    for (const side of l.area ? (['over'] as const) : SIDES) {
      const b = boxOf(l, side);
      if (b.x < 0 || b.y < 0 || b.x + b.w > view.w || b.y + b.h > view.h) continue;
      const wide = { x: b.x - GAP, y: b.y - GAP, w: b.w + GAP * 2, h: b.h + GAP * 2 };
      if (busy.some((o) => meet(wide, o))) continue;
      busy.push(b);
      out.set(l.id, side);
      break;
    }
  }
  return out;
}
