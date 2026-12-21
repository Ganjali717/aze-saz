// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { appIcons } from './icons';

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
    expect(m.icons).toHaveLength(3);
  });
});
