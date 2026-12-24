import type { Lang } from '../i18n/translate';

// Feature flags. Plain constants: flipping one is a reviewed code change.
export const features = {
  // Languages of the switch in the header; their strings are in i18n/.
  languages: ['az', 'en', 'ru'] as readonly Lang[],
} as const;
