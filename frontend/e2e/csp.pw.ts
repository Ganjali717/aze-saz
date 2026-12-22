import { expect, test } from '@playwright/test';
import { routes } from './routes';

// The site's Content-Security-Policy (EM 2026-12-22): sent with every page,
// YouTube only through youtube-nocookie and i.ytimg.com, and no page of the
// site breaks it.
test('CSP header and no violations on the key pages', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to (load|execute|apply|connect|frame)/i.test(m.text())) violations.push(m.text());
  });
  await page.exposeFunction('reportCSP', (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { reportCSP: (v: string) => void }).reportCSP(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  const res = await page.goto('/');
  const csp = res?.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("frame-src https://www.youtube-nocookie.com");
  expect(csp).toContain('https://i.ytimg.com');
  expect(csp).toContain("script-src 'self'");
  for (const r of routes.filter((x) => ['home', 'ashiqs', 'ashiq', 'hava', 'media', 'search', 'cms-login'].includes(x.name))) {
    await page.goto(r.path);
    await page.waitForLoadState('networkidle');
  }
  expect(violations).toEqual([]);
});
