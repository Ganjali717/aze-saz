// Everything that loads after «3D-də bax», in one file with three.js.
import balabanUrl from '@assets/balaban.glb?url';
import dressUrl from '@assets/geyim.glb?url';
import dressSazUrl from '@assets/geyim-sazla.glb?url';
import sazUrl from '@assets/saz.glb?url';
import { DRESS, DRESS_SAZ, pieceOf } from '../geyim/pieces';
import { BALABAN_PARTS, balabanPartOf } from '../balaban/parts';
import { loadModel } from './model';
import { partOf, PARTS } from './parts';

export { Model3D } from './Model3D';
export { SazStudio } from './SazStudio';
export { BalabanStudio } from '../balaban/BalabanStudio';

/** The models of the owner (assets/, 24.12). */
export const loadSaz = () => loadModel(sazUrl, 1.05, PARTS, partOf);
export const loadDress = (withSaz: boolean) => {
  const { parts } = withSaz ? DRESS_SAZ : DRESS;
  return loadModel(withSaz ? dressSazUrl : dressUrl, 1.89, parts, (n) => { const k = pieceOf(n); return k && parts.includes(k) ? k : undefined; });
};
/** The balaban of the owner (25.12), lightened; the holes are pieces of their own. */
export const loadBalaban = () => loadModel(balabanUrl, 0.3653, BALABAN_PARTS, balabanPartOf);
