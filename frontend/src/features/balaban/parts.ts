import type { Setup, View, WholeView } from '../saz3d/parts';

// What the picture and the 3D model of the balaban know about its parts, by
// the key of GET /instruments/balaban. Layout, not facts: names and
// descriptions come from the API. No three.js here.

export const BALABAN_PARTS = ['qamis', 'sixac', 'govde', 'barmaq', 'arxa'] as const;
export type BalabanPart = (typeof BALABAN_PARTS)[number];

/** By the names of the pieces in assets/balaban.glb. «Qisqac», the two sticks
 * at the tip of the reed, is none of the five. */
const PIECES: Record<string, BalabanPart> = { Qamis: 'qamis', Boyunduruq: 'sixac', Govde: 'govde', Barmaq_delikleri: 'barmaq', Arxa_delik: 'arxa' };
export const balabanPartOf = (piece: string): BalabanPart | undefined => PIECES[piece];

/** The model is 10 units tall and stands on y = 0, eight holes towards +z. */
const front = [0, 0, 1] as const;
const VIEWS: Record<BalabanPart, View> = {
  qamis: { mark: [-0.55, 8.72, 0.1], look: [0, 8.95, 0], far: 5.2, side: -0.5, above: 0.12 },
  sixac: { mark: [0.68, 9.22, 0.1], look: [0.1, 9.1, 0], far: 4, side: 0.35, above: 0.22 },
  govde: { mark: [0, 1.6, 0.31], faces: front, look: [0, 4, 0], far: 13, side: 0.55, above: 0.08 },
  barmaq: { mark: [-0.62, 5, 0.1], faces: front, look: [0, 5.2, 0], far: 9, side: 0.2, above: 0.05 },
  arxa: { mark: [0, 7.24, -0.33], faces: [0, 0, -1], look: [0, 7.1, 0], far: 5, side: Math.PI - 0.3, above: 0.08 },
};
const WHOLE: WholeView = { look: [0, 5, 0], far: 20.5, side: -0.35, above: 0.05 };
export const BALABAN: Setup<BalabanPart> = { parts: BALABAN_PARTS, views: VIEWS, whole: WHOLE, large: ['govde', 'qamis'], wide: 0.3 };

/** The angles offered by buttons. */
export const ANGLES = {
  front: { ...WHOLE, side: 0, above: 0 },
  side: { ...WHOLE, side: Math.PI / 2, above: 0.02 },
  back: { ...WHOLE, side: Math.PI, above: 0.02 },
  reed: { look: [0, 8.8, 0], far: 5.5, side: -0.35, above: 0.12 },
  holes: { look: [0, 5.2, 0], far: 9, side: 0.2, above: 0.05 },
} satisfies Record<string, WholeView>;

/** Points on assets/balaban.webp, in % of the image box. */
export const BALABAN_MARKS: Record<BalabanPart, { x: number; y: number }> = {
  qamis: { x: 45, y: 16.5 },
  sixac: { x: 70, y: 11.5 },
  govde: { x: 45, y: 82 },
  barmaq: { x: 18, y: 45.8 },
  arxa: { x: 74, y: 29.5 },
};
