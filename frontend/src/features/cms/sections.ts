import type { MessageKey } from '../../i18n/az';

// CMS sidebar sections: path segment, icon, label. Also the sections the
// Ctrl+K search offers.
export const SECTIONS: readonly (readonly [string, string, MessageKey])[] = [
  ['panel', '◈', 'cms.nav.dashboard'],
  ['material', '▤', 'cms.nav.material'],
  ['moderasiya', '⚑', 'cms.nav.moderation'],
  ['media', '▶', 'cms.nav.media'],
  ['istifadeci', '☺', 'cms.nav.users'],
  ['audit', '⧗', 'cms.nav.audit'],
  ['seo', '⌕', 'cms.nav.seo'],
  ['menyu', '☰', 'cms.nav.menus'],
  ['zibil', '♻', 'cms.nav.trash'],
  ['ayarlar', '⚙', 'cms.nav.settings'],
];
