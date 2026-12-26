/** The instruments that have a 3D model on their page, by address. */
const MODELS = new Set(['saz', 'balaban']);
export const hasModel = (slug: string) => MODELS.has(slug);
