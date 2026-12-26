import type { WholeView } from '../../saz3d/parts';
import type { Layout } from './layout';

const front = [0, 0, 1] as const;
const whole: WholeView = { look: [0, 5, 0], far: 20.5, side: -0.35, above: 0.05 };

/** «Qisqac», the two sticks at the tip of the reed, is none of the five
 * (Ganjali 26.12). */
export const BALABAN: Layout<'qamis' | 'sixac' | 'govde' | 'barmaq' | 'arxa'> = {
  pieces: { Qamis: 'qamis', Boyunduruq: 'sixac', Govde: 'govde', Barmaq_delikleri: 'barmaq', Arxa_delik: 'arxa' },
  metres: 0.3653,
  setup: {
    parts: ['qamis', 'sixac', 'govde', 'barmaq', 'arxa'],
    views: {
      qamis: { mark: [-0.55, 8.72, 0.1], look: [0, 8.95, 0], far: 5.2, side: -0.5, above: 0.12 },
      sixac: { mark: [0.68, 9.22, 0.1], look: [0.1, 9.1, 0], far: 4, side: 0.35, above: 0.22 },
      govde: { mark: [0, 1.6, 0.31], faces: front, look: [0, 4, 0], far: 13, side: 0.55, above: 0.08 },
      barmaq: { mark: [-0.62, 5, 0.1], faces: front, look: [0, 5.2, 0], far: 9, side: 0.2, above: 0.05 },
      arxa: { mark: [0, 7.24, -0.33], faces: [0, 0, -1], look: [0, 7.1, 0], far: 5, side: Math.PI - 0.3, above: 0.08 },
    },
    whole,
    large: ['govde', 'qamis'],
    wide: 0.3,
  },
  angles: {
    front: { ...whole, side: 0, above: 0 },
    side: { ...whole, side: Math.PI / 2, above: 0.02 },
    back: { ...whole, side: Math.PI, above: 0.02 },
    reed: { look: [0, 8.8, 0], far: 5.5, side: -0.35, above: 0.12 },
    holes: { look: [0, 5.2, 0], far: 9, side: 0.2, above: 0.05 },
  },
  marks: {
    qamis: { x: 45, y: 16.5 },
    sixac: { x: 70, y: 11.5 },
    govde: { x: 45, y: 82 },
    barmaq: { x: 18, y: 45.8 },
    arxa: { x: 74, y: 29.5 },
  },
};
