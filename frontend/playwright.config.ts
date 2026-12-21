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
  workers: process.env.CI ? 2 : 4,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: [
    {
      command: 'go run ./cmd/api serve',
      cwd: '../backend',
      url: 'http://localhost:8080/api/v1/health',
      env: { APP_ENV: 'development', API_ADDR: '127.0.0.1:8080', MEDIA_DIR: '/tmp/goyce-media-e2e' },
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
