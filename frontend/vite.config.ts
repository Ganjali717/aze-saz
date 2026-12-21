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

export default defineConfig({
  plugins: [
    react(),
    brandTitle(),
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
