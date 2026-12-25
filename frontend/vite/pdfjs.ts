// The parts of pdf.js the worker asks for by name, only when a file needs
// them: pictures in JPEG 2000 and JBIG2 (scans) and the fonts a PDF names
// without carrying them. From our own server; the CSP allows no other, and no
// WebAssembly, so the plain JavaScript decoders are the ones taken.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin } from 'vite';

export const PDFJS_DIR = 'pdfjs';

export function pdfjsFiles(): Plugin {
  const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const files = new Map<string, string>();
  for (const f of ['openjpeg_nowasm_fallback.js', 'jbig2_nowasm_fallback.js', 'LICENSE_OPENJPEG', 'LICENSE_JBIG2']) files.set(f, path.join(root, 'wasm', f));
  for (const f of readdirSync(path.join(root, 'standard_fonts'))) files.set(f, path.join(root, 'standard_fonts', f));
  return {
    name: 'pdfjs-files',
    generateBundle() {
      for (const [f, from] of files) this.emitFile({ type: 'asset', fileName: `${PDFJS_DIR}/${f}`, source: readFileSync(from) });
    },
    configureServer(server) {
      server.middlewares.use(`/${PDFJS_DIR}/`, (req, res, next) => {
        const from = files.get((req.url ?? '').replace(/^\//, '').replace(/\?.*/, ''));
        if (!from) { next(); return; }
        if (from.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
        res.end(readFileSync(from));
      });
    },
  };
}
