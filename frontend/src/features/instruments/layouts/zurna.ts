import type { WholeView } from '../../saz3d/parts';
import type { Layout } from './layout';

const front = [0, 0, 1] as const;
const whole: WholeView = { look: [0, 5.2, 0], far: 21.5, side: -0.35, above: 0.05 };

export const ZURNA: Layout<'qamis' | 'tagalaq' | 'mil' | 'govde' | 'barmaq' | 'arxa'> = {
  pieces: { Qamis: 'qamis', Disk: 'tagalaq', Mil: 'mil', Govde: 'govde', Barmaq_delikleri: 'barmaq', Arxa_delik: 'arxa' },
  metres: 0.3425,
  setup: {
    parts: ['qamis', 'tagalaq', 'mil', 'govde', 'barmaq', 'arxa'],
    views: {
      qamis: { mark: [0, 10.4, 0], look: [0, 9.7, 0], far: 3.4, side: -0.45, above: 0.15 },
      tagalaq: { mark: [0.68, 9.5, 0.68], look: [0, 9.46, 0], far: 4, side: -0.35, above: 0.3 },
      mil: { mark: [-0.55, 9.05, -0.55], look: [0, 9.2, 0], far: 3.9, side: -0.3, above: 0.02 },
      govde: { mark: [0, 1.3, 0.8], faces: front, look: [0, 4, 0], far: 13, side: 0.55, above: 0.08 },
      barmaq: { mark: [-0.75, 5.4, 0.1], faces: front, look: [0, 5.5, 0], far: 9, side: 0.2, above: 0.05 },
      arxa: { mark: [-0.65, 7.71, -0.1], faces: [0, 0, -1], look: [0, 7.6, 0], far: 5, side: Math.PI - 0.3, above: 0.08 },
    },
    whole,
    large: ['govde'],
    wide: 0.3,
  },
  angles: {
    front: { ...whole, side: 0, above: 0 },
    side: { ...whole, side: Math.PI / 2, above: 0.02 },
    back: { ...whole, side: Math.PI, above: 0.02 },
    reed: { look: [0, 9.4, 0], far: 4.4, side: -0.35, above: 0.12 },
    holes: { look: [0, 5.5, 0], far: 9, side: 0.2, above: 0.05 },
  },
  marks: {
    qamis: { x: 25, y: 4.5 },
    tagalaq: { x: 84, y: 9 },
    mil: { x: 22, y: 13.5 },
    govde: { x: 50, y: 80 },
    barmaq: { x: 23, y: 45 },
    arxa: { x: 77, y: 25 },
  },
};
