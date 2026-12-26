// Routes checked at every width (M2.9). Slugs come from the sample seed the
// API serves without a database (backend/internal/seed), as in CI.
export const routes: { name: string; path: string }[] = [
  { name: 'home', path: '/' },
  { name: 'ashiqs', path: '/ashiqlar' },
  { name: 'ashiqs-period', path: '/ashiqlar?view=period' },
  { name: 'lineage', path: '/ashiqlar/ustad-sagird' },
  { name: 'ashiq', path: '/ashiq/numune-asiq-1' },
  { name: 'instruments', path: '/ashiq-aletleri' },
  { name: 'instrument', path: '/ashiq-aletleri/saz' },
  { name: 'balaban', path: '/ashiq-aletleri/balaban' },
  { name: 'zurna', path: '/ashiq-aletleri/zurna' },
  { name: 'nagara', path: '/ashiq-aletleri/nagara' },
  { name: 'dress', path: '/ashiq-geyimi' },
  { name: 'havas', path: '/havalar' },
  { name: 'havas-passport', path: '/havalar?view=passport' },
  { name: 'hava', path: '/hava/goyce-gulu' },
  { name: 'notations', path: '/notlar' },
  { name: 'poems', path: '/seirler' },
  { name: 'poem', path: '/seir/qosma-numune-metn-1' },
  { name: 'library', path: '/kitabxana' },
  { name: 'publication', path: '/kitabxana/asiq-seneti-ve-musiqi-enenesi-numune' },
  { name: 'media', path: '/media' },
  { name: 'media-item', path: '/media/konsert-arxiv-numunesi-1' },
  { name: 'archive', path: '/arxiv' },
  { name: 'archive-item', path: '/arxiv/elyazma-numune-1' },
  { name: 'goyce', path: '/goyce' },
  { name: 'goyce-rayonlar', path: '/goyce/rayonlar' },
  { name: 'goyce-muhit', path: '/goyce/muhit' },
  { name: 'goyce-meclisler', path: '/goyce/meclisler' },
  { name: 'goyce-xerite', path: '/goyce/xerite' },
  { name: 'goyce-fotolar', path: '/goyce/fotolar' },
  { name: 'place', path: '/yer/goyce' },
  { name: 'lessons', path: '/tedris' },
  { name: 'lesson', path: '/tedris/mizrab-texnikasi' },
  { name: 'news', path: '/xeberler' },
  { name: 'news-item', path: '/xeberler/yubiley-tedbirleri-plani' },
  { name: 'about', path: '/haqqinda/missiya' },
  { name: 'about-editors', path: '/haqqinda/redaksiya' },
  { name: 'about-submit', path: '/haqqinda/teqdim' },
  { name: 'about-contact', path: '/haqqinda/elaqe' },
  { name: 'search', path: '/axtaris?q=g%C3%B6y%C3%A7%C9%99' },
  { name: 'not-found', path: '/yoxdur-bele-sehife' },
  { name: 'cms-login', path: '/cms/login' },
  { name: 'cms', path: '/cms' },
];

const allWidths = [320, 375, 768, 1024, 1280, 1440, 1920, 2560];

// E2E_WIDTHS: every PR checks 375,1024,1440; `full` runs and the daily
// schedule check all widths (CI economy, EM 2026-12-22). Unset: all.
const only = process.env.E2E_WIDTHS && process.env.E2E_WIDTHS !== 'all' ? process.env.E2E_WIDTHS.split(',').map(Number) : null;
export const widths = only ? allWidths.filter((w) => only.includes(w)) : allWidths;
