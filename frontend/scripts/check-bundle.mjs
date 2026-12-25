// Fails the build when the initial JavaScript (the entry script plus every
// chunk index.html preloads) exceeds the budget from ARCHITECTURE §13.
// Lazy route chunks are not counted: they load after the first render.
// Run after `vite build`.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = 180;
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const html = readFileSync(`${dist}index.html`, 'utf8');

const scripts = [
  ...html.matchAll(/<script[^>]+type="module"[^>]+src="\/([^"]+\.js)"/g),
  ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\/([^"]+\.js)"/g),
].map((m) => m[1]);
if (scripts.length === 0) throw new Error('no entry script found in dist/index.html');

let total = 0;
for (const file of new Set(scripts)) {
  const kb = gzipSync(readFileSync(dist + file), { level: 9 }).length / 1024;
  total += kb;
  console.log(`${kb.toFixed(1).padStart(7)} KB gz  ${file}`);
}
console.log(`${total.toFixed(1).padStart(7)} KB gz  initial JS (budget ${BUDGET_KB} KB)`);
// The 3D saz with three.js: a file of its own, loaded on demand (EM 24.12).
const SAZ_KB = 150;
const saz = readdirSync(`${dist}assets`).filter((f) => /^(view3d|Saz3D|three)[-.].*\.js$/.test(f));
if (saz.length !== 1) throw new Error(`one file of the 3D saz expected: ${saz.join(', ')}`);
const sazKb = gzipSync(readFileSync(`${dist}assets/${saz[0]}`), { level: 9 }).length / 1024;
console.log(`${sazKb.toFixed(1).padStart(7)} KB gz  ${saz[0]} (on demand, budget ${SAZ_KB} KB)`);
if (sazKb > SAZ_KB || scripts.some((f) => /view3d|Saz3D/.test(f))) {
  console.error('the 3D saz is over its budget or in the initial JS');
  process.exit(1);
}
// The map of Göyçə with MapLibre: loads when the map is seen (EM 24.12).
if (scripts.some((f) => /\/view-/.test(f)) || !readdirSync(`${dist}assets`).some((f) => /^view-.*\.js$/.test(f))) {
  console.error('the map must be a file of its own, outside the initial JS');
  process.exit(1);
}
// pdf.js (library and worker) comes with the reader of books only.
const pdf = readdirSync(`${dist}assets`).filter((f) => /^pdf\.(min|worker)/.test(f));
if (pdf.length !== 2 || scripts.some((f) => /pdf\.|ReaderPage/.test(f))) {
  console.error(`pdf.js must be two files of its own, outside the initial JS: ${pdf.join(', ')}`);
  process.exit(1);
}
if (total > BUDGET_KB) {
  console.error(`initial JS is over budget by ${(total - BUDGET_KB).toFixed(1)} KB`);
  process.exit(1);
}
