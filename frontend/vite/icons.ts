// Generates the PNG app icons and the web manifest from public/favicon.svg
// (logo mark C) at build time, so no binary icons live in git (EM decision
// M2.1). Rasterized with resvg (pure WASM/native, no libvips). In dev the
// same files are served from memory.
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import type { Plugin } from 'vite';

// rounded — the SVG as drawn (rounded background, transparent corners).
// square   — iOS draws its own rounded mask and fills transparency with
//            black, so the apple-touch icon is a full square.
// maskable — Android crops to any shape inside the central 80% circle (the
//            safe zone): full-bleed background, artwork shrunk into it.
type Variant = 'rounded' | 'square' | 'maskable';

interface IconSpec {
  file: string;
  size: number;
  variant: Variant;
}

const ICONS: IconSpec[] = [
  { file: 'apple-touch-icon.png', size: 180, variant: 'square' },
  { file: 'icon-192.png', size: 192, variant: 'rounded' },
  { file: 'icon-512.png', size: 512, variant: 'rounded' },
  { file: 'icon-maskable-512.png', size: 512, variant: 'maskable' },
];

// Background of logo mark C (--pom).
export const MASKABLE_BG = '#8f2d2a';
// Artwork scale for the maskable icon. The mark's outermost points (rotated
// square corners, saz head) lie ~0.39·size from the centre; ×0.9 keeps them
// inside the 0.40 safe-zone radius with a margin.
const MASKABLE_SCALE = 0.9;

const BG_RECT = /<rect\b[^>]*\srx="[^"]*"[^>]*\/>/;

// The SVG source for a variant. Exported for tests.
export function variantSvg(svg: string, variant: Variant): string {
  if (variant === 'rounded') return svg;
  const bg = BG_RECT.exec(svg)?.[0];
  if (!bg) throw new Error('favicon.svg: expected a rounded background <rect rx="…" />');
  if (variant === 'square') return svg.replace(bg, bg.replace(/\srx="[^"]*"/, ''));
  const view = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svg);
  if (!view?.[1] || view[1] !== view[2]) throw new Error('favicon.svg: expected a square viewBox="0 0 N N"');
  const c = Number(view[1]) / 2;
  const open = svg.indexOf('>', svg.indexOf('<svg')) + 1;
  const close = svg.lastIndexOf('</svg>');
  const art = svg.slice(open, close).replace(bg, '');
  return (
    svg.slice(0, open) +
    `<rect width="100%" height="100%" fill="${MASKABLE_BG}"/>` +
    `<g transform="translate(${c} ${c}) scale(${MASKABLE_SCALE}) translate(${-c} ${-c})">${art}</g>` +
    svg.slice(close)
  );
}

export interface ManifestInfo {
  name: string;
  shortName: string;
  themeColor: string;
  backgroundColor: string;
}

function render(svg: string, { size, variant }: IconSpec): Buffer {
  return new Resvg(variantSvg(svg, variant), { fitTo: { mode: 'width', value: size } }).render().asPng();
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
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      // A separate entry: "any maskable" would show the cropped artwork
      // where the platform does not mask.
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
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
