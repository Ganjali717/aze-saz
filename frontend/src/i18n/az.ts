// Azerbaijani UI strings: the primary language and the fallback for all others.
export const az = {
  'home.eyebrow': 'Rəqəmsal mədəni irs portalı',
  'home.lead': 'Portal hazırlanır. Bu, işçi karkasdır.',
  'home.sazAlt': 'Saz — Göyçə aşıq sənətinin əsas aləti',
  'api.checking': 'API yoxlanılır…',
  'api.ok': 'API işləyir',
  'api.down': 'API əlçatan deyil',
  'notFound.title': '404',
  'notFound.text': 'Səhifə tapılmadı.',
  'notFound.home': 'Ana səhifəyə',
} as const;

export type MessageKey = keyof typeof az;
export type Messages = Record<MessageKey, string>;
