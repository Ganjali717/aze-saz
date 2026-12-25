import { defineConfig } from '@playwright/test';

// Responsive and accessibility checks of the built site (M2.9). The API
// serves the sample seed from memory (no database), the site is the
// production build behind `vite preview`, which proxies /api like the dev
// server. Locally PW_CHROMIUM may point at an installed Chromium. Servers
// already running (CI starts them once for Playwright and Lighthouse) are
// reused.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.pw.ts',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: 4, // the runners of a public repository have 4 cores
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  // Production path (M4): the API serves the built dist with per-route
  // heads; build first (`npx vite build`).
  webServer: {
    command: 'go run ./cmd/api serve',
    cwd: '../backend',
    url: 'http://localhost:4173/api/v1/health',
    env: {
      APP_ENV: 'development',
      API_ADDR: '127.0.0.1:4173',
      MEDIA_DIR: '/tmp/goyce-media-e2e',
      WEB_DIR: '../frontend/dist',
    },
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
