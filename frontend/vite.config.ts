import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { brand } from './src/config/brand.ts';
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

// Preloads the home hero image (the LCP element) from index.html, so it is
// fetched with the entry script instead of after the lazy HomePage chunk.
// index.html serves every route for now; in M4 the Go server renders the
// head per route and keeps this preload on "/" only.
function heroPreload(): Plugin {
  return {
    name: 'hero-preload',
    apply: 'build',
    transformIndexHtml(_html, ctx) {
      const file = Object.keys(ctx.bundle ?? {}).find((f) => /^assets\/saz-940-[\w-]+\.webp$/.test(f));
      if (!file) throw new Error('hero-preload: saz-940 image is not in the bundle');
      return [{ tag: 'link', attrs: { rel: 'preload', as: 'image', href: `/${file}`, fetchpriority: 'high' }, injectTo: 'head' }];
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    brandTitle(),
    heroPreload(),
    appIcons(faviconSvg, {
      name: brand.fullName,
      shortName: brand.name,
      themeColor: '#16211f', // --night
      backgroundColor: '#f3ecdf', // --parch
    }),
  ],
  resolve: {
    alias: { '@assets': assetsDir },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    fs: { allow: [repoRoot] },
    watch: usePolling ? { usePolling: true, interval: 300 } : undefined,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:8080',
        changeOrigin: false,
      },
    },
  },
});
