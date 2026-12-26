import type { Setup, WholeView } from '../../saz3d/parts';

/** The angles offered by buttons (`instruments.view.*`). */
export type Angle = 'front' | 'side' | 'back' | 'top' | 'reed' | 'holes' | 'sticks';

/** What the picture and the 3D model of an instrument know about its parts,
 * by the key of GET /instruments/{slug}. Layout, not facts: names and
 * descriptions come from the API. No three.js here. */
export interface Layout<K extends string = string> {
  /** By the names of the pieces in assets/{slug}.glb. */
  pieces: Record<string, K>;
  /** How tall the model is in the file; the views count in tenths of that,
   * from y = 0, with the front towards +z. */
  metres: number;
  setup: Setup<K>;
  angles: Partial<Record<Angle, WholeView>>;
  /** Points on assets/{slug}.webp, in % of the image box. */
  marks: Record<K, { x: number; y: number }>;
}
