import { defineConfig } from '@playwright/test';

// The site on imported research data (PostgreSQL), not on the sample seed.
// Started by scripts/e2e-import.sh, which imports the packages and serves
// the built site; nothing is started here.
export default defineConfig({
  testDir: 'e2e-import',
  testMatch: '**/*.pw.ts',
  outputDir: 'test-results/import',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4174',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
});
