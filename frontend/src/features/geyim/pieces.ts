import type { Setup, View } from '../saz3d/parts';

// What the pictures and the 3D models of the ashiq's dress know about its
// pieces. Layout, not facts: the names are in i18n. No three.js here.

export const PIECES = ['papaq', 'koynek', 'kemer', 'shalvar', 'chekme'] as const;
export type PieceKey = (typeof PIECES)[number] | 'saz';

/** By the names in assets/geyim*.glb; the mannequin is none of them. */
export const pieceOf = (name: string): PieceKey | undefined => {
  const k = name.toLowerCase();
  return k === 'saz' || (PIECES as readonly string[]).includes(k) ? (k as PieceKey) : undefined;
};

type Marks = Partial<Record<PieceKey, { x: number; y: number }>>;

const front = [0, 0, 1] as const;
const VIEWS: Record<PieceKey, View> = {
  papaq: { mark: [0.11, 9.63, 0.72], faces: front, look: [0, 9.2, 0], far: 9, side: -0.35, above: 0.12 },
  koynek: { mark: [-0.53, 7.2, 0.56], faces: front, look: [0, 6.2, 0], far: 17, side: 0.3, above: 0.05 },
  kemer: { mark: [0.63, 5.5, 0.66], faces: front, look: [0, 5.4, 0], far: 12, side: 0.2, above: 0.12 },
  shalvar: { mark: [0.69, 3.49, 0.69], faces: front, look: [0, 3.3, 0], far: 14, side: -0.3, above: 0.05 },
  chekme: { mark: [-0.74, 1.59, 0.35], faces: front, look: [0, 1.1, 0.3], far: 11, side: -0.6, above: 0.2 },
  saz: { mark: [-0.53, 6.19, 2.17], faces: front, look: [0.5, 6.6, 1], far: 14, side: 0.05, above: 0.1 },
};

const whole = { look: [0, 5, 0] as const, far: 22, side: -0.25, above: 0.05 };
export const DRESS: Setup<PieceKey> = { parts: PIECES, views: VIEWS, whole, large: ['papaq', 'koynek', 'kemer', 'shalvar', 'chekme', 'saz'], wide: 0.65 };
/** With the saz the arms are elsewhere: the middle of the picture moves. */
export const DRESS_SAZ: Setup<PieceKey> = {
  ...DRESS,
  parts: [...PIECES, 'saz'],
  views: { ...VIEWS, koynek: { ...VIEWS.koynek, mark: [-0.63, 7.67, 0.36] } },
  whole: { ...whole, look: [0.6, 5, 0] },
};

/** Points on the pictures (assets/geyim*.webp, the models seen by the same
 * camera), in % of the box. */
export const DRESS_MARKS: Marks = {
  papaq: { x: 53.6, y: 9.5 }, koynek: { x: 44.8, y: 31 }, kemer: { x: 60.1, y: 45.8 }, shalvar: { x: 60.8, y: 63.2 }, chekme: { x: 41.6, y: 79.5 },
};
export const DRESS_SAZ_MARKS: Marks = {
  papaq: { x: 45.8, y: 9.2 }, koynek: { x: 35, y: 26.8 }, kemer: { x: 52.4, y: 45.9 }, shalvar: { x: 53.2, y: 63.3 }, chekme: { x: 33.8, y: 79.8 }, saz: { x: 41.7, y: 39.8 },
};
