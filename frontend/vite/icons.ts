// Generates the PNG app icons and the web manifest from public/favicon.svg
// (logo mark C) at build time, so no binary icons live in git (EM decision
// M2.1). Rasterized with resvg (pure WASM/native, no libvips). In dev the
// same files are served from memory.
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import type { Plugin } from 'vite';

interface IconSpec {
  file: string;
  size: number;
  // iOS draws its own rounded mask and fills transparency with black, so the
  // apple-touch icon is rendered as a full square.
  square: boolean;
}

const ICONS: IconSpec[] = [
  { file: 'apple-touch-icon.png', size: 180, square: true },
  { file: 'icon-192.png', size: 192, square: false },
  { file: 'icon-512.png', size: 512, square: false },
];

export interface ManifestInfo {
  name: string;
  shortName: string;
  themeColor: string;
  backgroundColor: string;
}

function render(svg: string, { size, square }: IconSpec): Buffer {
  const source = square ? svg.replace(/(<rect\b[^>]*?)\srx="[^"]*"/, '$1') : svg;
  if (square && source === svg) throw new Error('favicon.svg: expected a rounded background <rect rx="…">');
  return new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
}

function buildFiles(svgPath: string, info: ManifestInfo): Map<string, { type: string; body: Buffer | string }> {
  const svg = readFileSync(svgPath, 'utf8');
  const files = new Map<string, { type: string; body: Buffer | string }>();
  for (const spec of ICONS) files.set(spec.file, { type: 'image/png', body: render(svg, spec) });
  const manifest = {
    name: info.name,
    short_name: info.shortName,
    lang: 'az',
    start_url: '/',
    display: 'browser',
    theme_color: info.themeColor,
    background_color: info.backgroundColor,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  };
  files.set('manifest.webmanifest', { type: 'application/manifest+json', body: JSON.stringify(manifest, null, 2) });
  return files;
}

export function appIcons(svgPath: string, info: ManifestInfo): Plugin {
  let files: ReturnType<typeof buildFiles> | undefined;
  const get = () => (files ??= buildFiles(svgPath, info));
  return {
    name: 'app-icons',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const f = req.url ? get().get(req.url.slice(1)) : undefined;
        if (!f) {
          next();
          return;
        }
        res.setHeader('Content-Type', f.type);
        res.end(f.body);
      });
    },
    generateBundle() {
      for (const [fileName, f] of get()) this.emitFile({ type: 'asset', fileName, source: f.body });
    },
    transformIndexHtml: () => [
      { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' }, injectTo: 'head' },
      { tag: 'meta', attrs: { name: 'theme-color', content: info.themeColor }, injectTo: 'head' },
    ],
  };
}
