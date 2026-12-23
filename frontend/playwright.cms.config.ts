import { defineConfig } from '@playwright/test';

// The CMS on the real API and PostgreSQL, no mocks (EM 23.12). Started by
// scripts/e2e-cms.sh; one worker, one sign-in (a TOTP code works once).
export default defineConfig({
  testDir: 'e2e-cms',
  testMatch: '**/*.pw.ts',
  outputDir: 'test-results/cms',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4175',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
});
