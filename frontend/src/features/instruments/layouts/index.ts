import balabanUrl from '@assets/balaban.webp';
import nagaraUrl from '@assets/nagara.webp';
import zurnaUrl from '@assets/zurna.webp';
import { BALABAN } from './balaban';
import type { Layout } from './layout';
import { NAGARA } from './nagara';
import { ZURNA } from './zurna';

/** The instruments shown the way of the balaban (Ganjali 25.12 and 26.12):
 * a picture of the model, the model, no playing. The saz has its own page. */
export type Drawn = 'balaban' | 'zurna' | 'nagara';

export const LAYOUTS: Record<Drawn, Layout> = { balaban: BALABAN, zurna: ZURNA, nagara: NAGARA };
export const PICTURES: Record<Drawn, { src: string; width: number; height: number }> = {
  balaban: { src: balabanUrl, width: 320, height: 1280 },
  zurna: { src: zurnaUrl, width: 320, height: 1280 },
  nagara: { src: nagaraUrl, width: 840, height: 1280 },
};
export const isDrawn = (slug: string): slug is Drawn => slug in LAYOUTS;
