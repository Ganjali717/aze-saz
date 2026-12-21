import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { brand } from './src/config/brand.ts';
import { az } from './src/i18n/az.ts';
import { appIcons } from './vite/icons.ts';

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
// "/" only. It reads the section titles from head.json, written here from
// az.ts, so the strings keep living in one place.
function headTitles(): Plugin {
  const keys = {
    ashiqs: 'ashiqs.title',
    lineage: 'nav.ashiqs.lineage',
    havas: 'havas.title',
    notations: 'notations.title',
    poems: 'poems.title',
    library: 'library.title',
    media: 'media.title',
    archive: 'archive.title',
    lessons: 'lessons.title',
    news: 'news.title',
    goyce: 'goyce.title',
    about: 'about.title',
    instruments: 'nav.ashiqs.instruments',
    search: 'search.pageTitle',
    cms: 'cms.title',
  } as const;
  return {
    name: 'head-titles',
    apply: 'build',
    generateBundle() {
      const titles: Record<string, string> = { description: brand.fullName };
      for (const [k, key] of Object.entries(keys)) titles[k] = az[key];
      this.emitFile({ type: 'asset', fileName: 'head.json', source: JSON.stringify(titles, null, 2) });
    },
  };
}

// Code shared by the pages (cards, badges, list widgets, helpers) goes into
// one chunk that loads with the entry (modulepreload). Without it, every lazy
// page pulled 5–8 tiny chunks that raced the fonts on a slow connection:
// LCP 2.8–3.1 s on mobile, now ~1.7–2.0 s. Pages themselves stay lazy; the
// initial JS budget is checked in CI.
const SHARED = /\/src\/(components\/ui|lib|features\/catalog)\/|\/src\/features\/[^/]+\/[A-Z]\w*Card\.tsx$/;

export default defineConfig({
  plugins: [
    react(),
    brandTitle(),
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
