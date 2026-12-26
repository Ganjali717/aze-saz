import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { brand } from './src/config/brand.ts';
import { az } from './src/i18n/az.ts';
import { azCms } from './src/i18n/azCms.ts';
import { en } from './src/i18n/en.ts';
import { ru } from './src/i18n/ru.ts';
import { appIcons } from './vite/icons.ts';
import { pdfjsFiles } from './vite/pdfjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const assetsDir = fileURLToPath(new URL('../assets', import.meta.url));
const faviconSvg = fileURLToPath(new URL('./public/favicon.svg', import.meta.url));

// Inside Docker on macOS/Windows bind mounts do not deliver fs events, so the
// dev container sets VITE_USE_POLLING=true.
const usePolling = process.env.VITE_USE_POLLING === 'true';

// Fills the static <title> from brand.ts so the name lives in one place.
// Per-route titles and meta tags are injected by the Go server in M4.
function brandTitle(): Plugin {
  return {
    name: 'brand-title',
    transformIndexHtml: (html) => html.replace('%BRAND_TITLE%', `${brand.name} — ${brand.tagline}`),
  };
}

// Per-route head (M4): the Go server renders <title>, description, Open
// Graph and preloads into index.html per route, including the hero image on
// "/" only. It reads the titles and leads of the pages from head.json, written
// here from az.ts (head.en.json and head.ru.json from the others), so the strings keep living in one place.
function headTitles(): Plugin {
  const keys = {
    home: 'home.hero.title',
    'home.lead': 'home.meta',
    'hero.lead': 'home.hero.lead',
    'hero.ask': 'home.hero.ask',
    'hero.ashiqs': 'home.lead.ashiqs',
    'hero.havas': 'home.lead.havas',
    'hero.poems': 'home.lead.poems',
    ashiqs: 'ashiqs.title',
    'ashiqs.lead': 'ashiqs.lead',
    lineage: 'nav.ashiqs.lineage',
    'lineage.lead': 'lineage.lead',
    havas: 'havas.title',
    'havas.lead': 'havas.lead',
    notations: 'notations.title',
    'notations.lead': 'notations.lead',
    poems: 'poems.title',
    'poems.lead': 'poems.lead',
    library: 'library.title',
    'library.lead': 'library.lead',
    media: 'media.title',
    'media.lead': 'media.lead',
    archive: 'archive.title',
    'archive.lead': 'archive.lead',
    lessons: 'lessons.title',
    'lessons.lead': 'lessons.lead',
    news: 'news.title',
    'news.lead': 'news.lead',
    goyce: 'goyce.title',
    'goyce.lead': 'goyce.lead',
    'goyce/umumi': 'goyce.title',
    'goyce/umumi.lead': 'goyce.lead',
    'goyce/xerite': 'goyce.title',
    'goyce/xerite.lead': 'goyce.lead',
    'goyce/rayonlar': 'nav.goyce.rayonlar',
    'goyce/rayonlar.lead': 'goyce.districtsLead',
    'goyce/muhit': 'nav.goyce.muhit',
    'goyce/muhit.lead': 'goyce.muhitLead',
    'goyce/meclisler': 'nav.goyce.meclisler',
    'goyce/meclisler.lead': 'goyce.meclisLead',
    'goyce/fotolar': 'nav.goyce.fotolar',
    'goyce/fotolar.lead': 'goyce.photosLead',
    'about/missiya': 'nav.about.missiya',
    'about/redaksiya': 'nav.about.redaksiya',
    'about/terefdaslar': 'nav.about.terefdaslar',
    'about/huquq': 'nav.about.huquq',
    'about/teqdim': 'form.submit.title',
    'about/teqdim.lead': 'form.submit.lead',
    'about/elaqe': 'form.contact.title',
    'about/elaqe.lead': 'form.contact.lead',
    instruments: 'instruments.title',
    'instruments.lead': 'instruments.lead',
    dress: 'dress.title',
    'dress.lead': 'dress.lead',
    vision: 'vis.pageTitle',
    'vision.lead': 'vis.pageLead',
    search: 'search.pageTitle',
    cms: 'cms.title',
  } as const;
  return {
    name: 'head-titles',
    apply: 'build',
    generateBundle() {
      const own = { ...az, ...azCms };
      for (const [file, words] of [['head.json', own], ['head.en.json', { ...own, ...en }], ['head.ru.json', { ...own, ...ru }]] as const) {
        const titles: Record<string, string> = { description: brand.fullName };
        for (const [k, key] of Object.entries(keys)) titles[k] = words[key];
        titles['about/missiya'] = brand.name;
        this.emitFile({ type: 'asset', fileName: file, source: JSON.stringify(titles, null, 2) });
      }
    },
  };
}

// Code shared by the pages (cards, badges, list widgets, helpers) goes into
// one chunk that loads with the entry (modulepreload). Without it, every lazy
// page pulled 5–8 tiny chunks that raced the fonts on a slow connection:
// LCP 2.8–3.1 s on mobile, now ~1.7–2.0 s. Pages themselves stay lazy; the
// initial JS budget is checked in CI. The file field belongs to the forms and
// the CMS: it waits for them.
const SHARED = /\/src\/(components\/ui\/(?!FileDrop|fileDropRules)|lib\/|features\/catalog\/)|\/src\/features\/[^/]+\/[A-Z]\w*Card\.tsx$/;

export default defineConfig({
  plugins: [
    react(),
    brandTitle(),
    pdfjsFiles(),
    headTitles(),
    appIcons(faviconSvg, {
      name: brand.name,
      shortName: brand.name,
      themeColor: '#16211f', // --night
      backgroundColor: '#f3ecdf', // --parch
    }),
  ],
  build: {
    // Fonts stay files: inlined they would bloat the render-blocking CSS and
    // need data: in the CSP font-src.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    // .vite/manifest.json: the Go server preloads each route's chunk (M4).
    manifest: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'shared', test: SHARED }],
        },
      },
    },
  },
  resolve: {
    alias: { '@assets': assetsDir },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    fs: { allow: [repoRoot] },
    watch: usePolling ? { usePolling: true, interval: 300 } : undefined,
    proxy: Object.fromEntries(
      // The API and the SEO files it serves (robots.txt, sitemap.xml).
      ['/api', '/_media', '/robots.txt', '/sitemap.xml'].map((p) => [
        p,
        { target: process.env.API_PROXY_TARGET ?? 'http://localhost:8080', changeOrigin: false },
      ]),
    ),
  },
});
