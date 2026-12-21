// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { appIcons, MASKABLE_BG, variantSvg } from './icons';

const svg = fileURLToPath(new URL('../public/favicon.svg', import.meta.url));
const info = { name: 'Full', shortName: 'Short', themeColor: '#16211f', backgroundColor: '#f3ecdf' };

type Emitted = { fileName: string; source: Buffer | string };

function emitted(): Map<string, Emitted['source']> {
  const files = new Map<string, Emitted['source']>();
  const plugin = appIcons(svg, info);
  const hook = plugin.generateBundle as unknown as (this: { emitFile: (f: Emitted) => void }) => void;
  hook.call({ emitFile: (f) => files.set(f.fileName, f.source) });
  return files;
}

function pngSize(png: Buffer) {
  return { w: png.readUInt32BE(16), h: png.readUInt32BE(20) };
}

// Alpha of the top-left pixel of an 8-bit RGBA PNG. Every PNG filter leaves
// the first pixel of the first row unchanged (no left or upper neighbour),
// so no unfiltering is needed.
function cornerAlpha(png: Buffer): number {
  expect(png[24]).toBe(8); // bit depth
  expect(png[25]).toBe(6); // colour type RGBA
  const idat: Buffer[] = [];
  for (let off = 8; off < png.length; ) {
    const len = png.readUInt32BE(off);
    if (png.toString('latin1', off + 4, off + 8) === 'IDAT') idat.push(png.subarray(off + 8, off + 8 + len));
    off += len + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  return raw.readUInt8(4); // [filter, R, G, B, A]
}

describe('appIcons', () => {
  const files = emitted();

  it.each([
    ['apple-touch-icon.png', 180],
    ['icon-192.png', 192],
    ['icon-512.png', 512],
    ['icon-maskable-512.png', 512],
  ])('%s is a %ipx PNG', (name, size) => {
    const png = files.get(name) as Buffer;
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(pngSize(png)).toEqual({ w: size, h: size });
  });

  it('renders the apple-touch icon square (opaque corner), the others rounded', () => {
    expect(cornerAlpha(files.get('apple-touch-icon.png') as Buffer)).toBe(255);
    expect(cornerAlpha(files.get('icon-192.png') as Buffer)).toBe(0);
  });

  it('writes a manifest with names from the caller (brand.ts)', () => {
    const m = JSON.parse(files.get('manifest.webmanifest') as string) as Record<string, unknown>;
    expect(m.name).toBe('Full');
    expect(m.short_name).toBe('Short');
    const icons = m.icons as { src: string; purpose: string }[];
    expect(icons).toHaveLength(4);
    expect(icons.filter((i) => i.purpose === 'maskable')).toEqual([
      expect.objectContaining({ src: '/icon-maskable-512.png', sizes: '512x512', purpose: 'maskable' }),
    ]);
    expect(icons.some((i) => i.purpose.includes(' '))).toBe(false); // no "any maskable"
  });

  it('maskable: full-bleed background, artwork only inside the 80% safe zone', () => {
    const size = 512;
    const source = variantSvg(readFileSync(svg, 'utf8'), 'maskable');
    const px = new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().pixels;
    const bg = [1, 3, 5].map((i) => parseInt(MASKABLE_BG.slice(i, i + 2), 16));
    const c = size / 2;
    const safe = 0.4 * size;
    let outsideDiffers = 0;
    let insideDiffers = 0;
    let transparent = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        if (px[i + 3] !== 255) transparent++;
        const same = Math.abs((px[i] ?? 0) - (bg[0] ?? 0)) + Math.abs((px[i + 1] ?? 0) - (bg[1] ?? 0)) + Math.abs((px[i + 2] ?? 0) - (bg[2] ?? 0)) < 6;
        if (Math.hypot(x + 0.5 - c, y + 0.5 - c) > safe) outsideDiffers += same ? 0 : 1;
        else insideDiffers += same ? 0 : 1;
      }
    }
    expect(transparent).toBe(0); // full-bleed
    expect(outsideDiffers).toBe(0);
    expect(insideDiffers).toBeGreaterThan(1000); // the mark is actually drawn
  });
});
