/** All the models so far are his own work (Ganjali 26.12). */
const GANJALI = 'Ganjali İmanov';

/** The instruments that have a 3D model on their page, by address, and who
 * made it. */
const MODELS = new Map<string, string>([
  ['saz', GANJALI],
  ['balaban', GANJALI],
  ['zurna', GANJALI],
  ['nagara', GANJALI],
]);
export const hasModel = (slug: string) => MODELS.has(slug);
export const modelAuthor = (slug: string) => MODELS.get(slug) ?? null;
