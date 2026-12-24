// Lighthouse of the main pages, mobile and desktop, the median of three runs.
//   node scripts/perf/lighthouse.mjs http://127.0.0.1:8099 [runs] [path …]
// CHROME_PATH: the Chromium of Playwright. Run it with nothing else running.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const [base, runs = '3', ...only] = process.argv.slice(2);
const cli = fileURLToPath(new URL('../../frontend/node_modules/lighthouse/cli/index.js', import.meta.url));
const first = async (kind, want) => {
  const { items } = await (await fetch(`${base}/api/v1/${kind}?limit=48`)).json();
  return (items.find((x) => x.slug === want) ?? items[0]).slug;
};
const pages = only.length ? only : ['/', '/ashiqlar', `/ashiq/${await first('ashiqs', 'asiq-elesger')}`, '/havalar', `/hava/${await first('havas')}`, '/goyce', '/ashiq-aletleri/saz', '/ashiq-geyimi'];
const middle = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const out = `${tmpdir()}/lh-${process.pid}.json`;

console.log('| Страница | Вид | Баллы | FCP, с | LCP, с | TBT, мс | CLS | Запросов | КБ |\n|---|---|---|---|---|---|---|---|---|');
for (const page of pages) {
  for (const form of ['mobile', 'desktop']) {
    const got = [];
    for (let i = 0; i < Number(runs); i++) {
      execFileSync('node', [cli, base + page, '--quiet', '--only-categories=performance', '--output=json', `--output-path=${out}`, '--chrome-flags=--no-sandbox --headless=new', ...(form === 'desktop' ? ['--preset=desktop'] : [])], { stdio: ['ignore', 'ignore', 'inherit'] });
      const { audits: a, categories } = JSON.parse(readFileSync(out, 'utf8'));
      const requests = a['network-requests'].details.items;
      got.push([categories.performance.score * 100, a['first-contentful-paint'].numericValue / 1000, a['largest-contentful-paint'].numericValue / 1000, a['total-blocking-time'].numericValue, a['cumulative-layout-shift'].numericValue, requests.length, requests.reduce((n, r) => n + (r.transferSize ?? 0), 0) / 1024]);
    }
    const m = got[0].map((_, k) => middle(got.map((g) => g[k])));
    console.log(`| ${page} | ${form} | ${m[0].toFixed(0)} | ${m[1].toFixed(2)} | ${m[2].toFixed(2)} | ${m[3].toFixed(0)} | ${m[4].toFixed(3)} | ${m[5]} | ${m[6].toFixed(0)} |`);
  }
}
rmSync(out, { force: true });
