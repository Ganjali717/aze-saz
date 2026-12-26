import type { WholeView } from '../../saz3d/parts';
import type { Layout } from './layout';

const whole: WholeView = { look: [1.7, 4.7, 0], far: 21, side: -0.3, above: 0.42 };

/** The drum stands on its lower skin, its strap to the right, two sticks on
 * the upper skin. */
export const NAGARA: Layout<'uz' | 'govde' | 'kendir' | 'kemer' | 'yogun' | 'nazik'> = {
  pieces: { Deri_ust: 'uz', Deri_alt: 'uz', Govde: 'govde', Ip: 'kendir', Kemer: 'kemer', Toxmaq: 'yogun', Cubuq: 'nazik' },
  metres: 0.386,
  setup: {
    parts: ['uz', 'govde', 'kendir', 'kemer', 'yogun', 'nazik'],
    views: {
      uz: { mark: [2, 9.4, 2.7], faces: [0, 1, 0], look: [0, 9, 0], far: 12, side: -0.3, above: 0.9 },
      govde: { mark: [0.6, 4.7, 4.7], faces: [0, 0, 1], look: [0, 4.7, 0], far: 12, side: -0.1, above: 0.12 },
      kendir: { mark: [-3.3, 6, 3.4], faces: [-0.7, 0, 0.7], look: [-2.6, 5, 2.4], far: 7, side: -0.75, above: 0.15 },
      kemer: { mark: [6.8, 3.6, 2.2], look: [5.6, 4, 2.2], far: 9, side: 0.5, above: 0.15 },
      yogun: { mark: [-2.6, 10, 2.1], look: [-0.9, 9.6, 0.4], far: 11, side: -0.4, above: 0.75 },
      nazik: { mark: [-3.6, 9.9, -3], look: [0.3, 9.5, -1.2], far: 12, side: 0.25, above: 0.75 },
    },
    whole,
    large: ['uz', 'govde'],
    wide: 1.4,
  },
  angles: {
    front: { ...whole, side: 0, above: 0.05 },
    side: { ...whole, side: Math.PI / 2, above: 0.05 },
    back: { ...whole, side: Math.PI, above: 0.05 },
    top: { look: [1.4, 8, 0], far: 19, side: 0, above: 1.35 },
    sticks: { look: [0, 9.6, 0], far: 11, side: -0.3, above: 0.7 },
  },
  marks: {
    uz: { x: 58, y: 33 },
    govde: { x: 48, y: 57 },
    kendir: { x: 34, y: 66 },
    kemer: { x: 79, y: 54 },
    yogun: { x: 24, y: 30 },
    nazik: { x: 7, y: 24.5 },
  },
};
