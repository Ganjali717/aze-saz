import type { Lang } from '../i18n/translate';

// Feature flags. Plain constants: flipping one is a reviewed code change.
export const features = {
  // Languages offered in the topbar switch. EN and RU are added here once
  // their strings exist in i18n/en.ts and i18n/ru.ts (EM decision M2.1).
  languages: ['az'] as readonly Lang[],
} as const;
