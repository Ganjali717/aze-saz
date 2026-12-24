// What the picture and the 3D model of the saz know about its parts, by the
// key of GET /instruments/saz. Layout, not facts: names and descriptions come
// from the API. No three.js here: the page reads this file too.

export const PARTS = ['qulaq', 'qol', 'perde', 'canaq', 'qapaq', 'xerek'] as const;
export type PartKey = (typeof PARTS)[number];
export const isPart = (key: string): key is PartKey => (PARTS as readonly string[]).includes(key);

/** Points on assets/saz.webp, in % of the image box. */
export const HOTSPOTS: Record<PartKey, { x: number; y: number }> = {
  qulaq: { x: 62, y: 11 },
  perde: { x: 66, y: 30 },
  qol: { x: 66, y: 46 },
  qapaq: { x: 74, y: 76 },
  canaq: { x: 28, y: 84 },
  xerek: { x: 79, y: 91 },
};

/** The parts by the names of the pieces in assets/saz.glb. The strings and
 * what holds them are none of the six. */
const PIECES: [RegExp, PartKey][] = [
  [/^(front|side)_(peg|coil)_\d+$/, 'qulaq'],
  [/^(neck|cap|nut)$/, 'qol'],
  [/^(frets|body_frets)$/, 'perde'],
  [/^bowl$/, 'canaq'],
  [/^(soundboard|inlay)$/, 'qapaq'],
  [/^bridge$/, 'xerek'],
];
export const partOf = (piece: string): PartKey | undefined => PIECES.find(([name]) => name.test(piece))?.[1];

type Point = readonly [x: number, y: number, z: number];

export interface View {
  /** Where the number of the part is, on its surface. */
  mark: Point;
  /** Where that surface faces; none: seen from everywhere. */
  faces?: Point;
  /** What the camera looks at, from how far, from which side (0: the front;
   * radians) and from how high above. */
  look: Point;
  far: number;
  side: number;
  above: number;
}

/** The model is 10 units tall and stands on y = 0, its strings towards +z. */
export const VIEWS: Record<PartKey, View> = {
  qulaq: { mark: [0.12, 8.95, 0.08], look: [0, 8.9, 0], far: 6, side: -0.55, above: 0.1 },
  qol: { mark: [0, 4.75, 0.06], faces: [0, 0, 1], look: [0, 5.8, 0], far: 10, side: 0.75, above: 0.05 },
  perde: { mark: [0, 6.6, 0.06], faces: [0, 0, 1], look: [0, 6, 0], far: 6, side: 0.25, above: 0.15 },
  canaq: { mark: [-1.02, 1.15, -0.5], faces: [-1, 0, -0.1], look: [0, 1.7, -0.3], far: 9, side: -2.35, above: 0.15 },
  qapaq: { mark: [0.4, 2, 0.1], faces: [0, 0, 1], look: [0, 1.9, 0], far: 9, side: 0, above: 0.05 },
  xerek: { mark: [0.42, 0.7, 0.1], faces: [0, 0, 1], look: [0, 0.9, 0.1], far: 5, side: 0.45, above: 0.4 },
};

export type WholeView = Pick<View, 'look' | 'far' | 'side' | 'above'>;

/** What the stage needs to know about a model: its parts and how to look at them. */
export interface Setup<K extends string> {
  parts: readonly K[];
  views: Record<K, View>;
  whole: WholeView;
  /** Large parts are lit softly, small ones in another colour. */
  large: readonly K[];
  /** The least width of the box, as a share of its height, that shows the
   * model whole; a narrower one moves the camera back. */
  wide: number;
}

export const WHOLE: WholeView = { look: [0, 5, 0], far: 20.5, side: -0.45, above: 0.05 };
export const SAZ: Setup<PartKey> = { parts: PARTS, views: VIEWS, whole: WHOLE, large: ['qol', 'canaq', 'qapaq'], wide: 0.6 };

/** Old and small devices keep the picture: the model would be slow there. */
export function isWeak(nav: { deviceMemory?: number; hardwareConcurrency?: number; connection?: { saveData?: boolean } }): boolean {
  if (nav.connection?.saveData) return true;
  return (nav.deviceMemory ?? 8) <= 2 && (nav.hardwareConcurrency ?? 8) <= 4;
}

/** Asked on a canvas of its own: three.js writes an error to the console when
 * there is no WebGL. */
export function hasWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}
