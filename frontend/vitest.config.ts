import { mergeConfig } from 'vite';
import { defineConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      // Process CSS so `?raw` imports (contrast test) see the real stylesheet.
      css: true,
      restoreMocks: true,
      // Playwright suites (e2e/*.pw.ts) run in their own CI job.
      exclude: ['node_modules/**', 'dist/**', 'e2e/**'],
    },
  }),
);
