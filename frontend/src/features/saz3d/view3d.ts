// Everything that loads after «3D-də bax», in one file with three.js.
import balabanUrl from '@assets/balaban.glb?url';
import nagaraUrl from '@assets/nagara.glb?url';
import zurnaUrl from '@assets/zurna.glb?url';
import dressUrl from '@assets/geyim.glb?url';
import dressSazUrl from '@assets/geyim-sazla.glb?url';
import sazUrl from '@assets/saz.glb?url';
import { DRESS, DRESS_SAZ, pieceOf } from '../geyim/pieces';
import { LAYOUTS, type Drawn } from '../instruments/layouts';
import { loadModel } from './model';
import { partOf, PARTS } from './parts';

export { Model3D } from './Model3D';
export { SazStudio } from './SazStudio';
export { InstrumentStudio } from '../instruments/InstrumentStudio';

/** The models of the owner (assets/, 24.12). */
export const loadSaz = () => loadModel(sazUrl, 1.05, PARTS, partOf);
export const loadDress = (withSaz: boolean) => {
  const { parts } = withSaz ? DRESS_SAZ : DRESS;
  return loadModel(withSaz ? dressSazUrl : dressUrl, 1.89, parts, (n) => { const k = pieceOf(n); return k && parts.includes(k) ? k : undefined; });
};
/** The models of 25.12, lightened; the holes are pieces of their own. */
const DRAWN: Record<Drawn, string> = { balaban: balabanUrl, zurna: zurnaUrl, nagara: nagaraUrl };
export const loadDrawn = (slug: Drawn) => {
  const { metres, setup, pieces } = LAYOUTS[slug];
  return loadModel(DRAWN[slug], metres, setup.parts, (n) => pieces[n]);
};
