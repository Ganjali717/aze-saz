/** The instruments that have a 3D model on their page, by address, and who
 * made it, where that is known (Ganjali 26.12). */
const MODELS = new Map<string, string | null>([
  ['saz', null],
  ['balaban', 'Ganjali İmanov'],
]);
export const hasModel = (slug: string) => MODELS.has(slug);
export const modelAuthor = (slug: string) => MODELS.get(slug) ?? null;
