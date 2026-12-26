/** Who made the models that came with the brief of 25.12 (Ganjali 26.12). */
const GANJALI = 'Ganjali İmanov';

/** The instruments that have a 3D model on their page, by address, and who
 * made it, where that is known. */
const MODELS = new Map<string, string | null>([
  ['saz', null],
  ['balaban', GANJALI],
  ['zurna', GANJALI],
  ['nagara', GANJALI],
]);
export const hasModel = (slug: string) => MODELS.has(slug);
export const modelAuthor = (slug: string) => MODELS.get(slug) ?? null;
