import type { PoemText } from '../../api/types';
import type { MessageKey } from '../../i18n/az';

// Text layers of a poem, as the editors keep them: the source text, its
// transcription, a normalized spelling, the published version and variants
// by source. Only layers that exist are shown.
export type Layer = 'published' | 'original' | 'transcription' | 'normalized' | 'variants';
export const LAYERS: Layer[] = ['published', 'original', 'transcription', 'normalized', 'variants'];
export const layerLabel: Record<Layer, MessageKey> = {
  published: 'poem.layer.published',
  original: 'poem.layer.original',
  transcription: 'poem.layer.transcription',
  normalized: 'poem.layer.normalized',
  variants: 'poem.layer.variants',
};

export function availableLayers(text: PoemText): Layer[] {
  return LAYERS.filter((l) => (l === 'variants' ? text.variants.length > 0 : Boolean(text[l])));
}
