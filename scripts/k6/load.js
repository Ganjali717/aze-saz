// Load on the production path (M4): pages served by the API with per-route
// heads, the public API and the sitemap. VUS and DURATION come from env:
// memory job 20 VUs × 10 min; smoke 200 VUs × 1 min.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE || 'http://localhost:8080';

export const options = {
  vus: Number(__ENV.VUS || 20),
  duration: __ENV.DURATION || '10m',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: [`p(95)<${__ENV.P95 || 800}`],
  },
};

const pages = ['/', '/ashiqlar', '/ashiq/elesger', '/hava/goyce-gulu', '/havalar', '/kitabxana', '/goyce', '/media'];
const api = ['/api/v1/home', '/api/v1/site', '/api/v1/ashiqs?limit=24', '/api/v1/havas?limit=24', '/api/v1/meta', '/sitemap.xml'];

export default function () {
  const p = pages[Math.floor(Math.random() * pages.length)];
  const r = http.get(BASE + p, { headers: { 'Accept-Encoding': 'gzip' } });
  check(r, { 'page 200': (x) => x.status === 200, 'page has title': (x) => String(x.body).includes('<title>') });
  for (const a of api) {
    const res = http.get(BASE + a, { headers: { 'Accept-Encoding': 'gzip' } });
    check(res, { 'api 200': (x) => x.status === 200 });
  }
  sleep(1);
}
