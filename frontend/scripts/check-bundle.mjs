// Fails the build when the initial JavaScript (the entry script plus every
// chunk index.html preloads) exceeds the budget from ARCHITECTURE §13.
// Lazy route chunks are not counted: they load after the first render.
// Run after `vite build`.
import { readFileSync } from 'node:fs';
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
if (total > BUDGET_KB) {
  console.error(`initial JS is over budget by ${(total - BUDGET_KB).toFixed(1)} KB`);
  process.exit(1);
}
