// Lighthouse CI (EM M2.9): mobile preset (Moto G Power, simulated slow 4G),
// three runs per page against the local preview + API. The servers are
// started by the CI job (see .github/workflows/ci.yml, job e2e).
const base = 'http://127.0.0.1:4173';
module.exports = {
  ci: {
    collect: {
      url: ['/', '/ashiqlar', '/ashiq/numune-asiq-1', '/hava/goyce-gulu'].map((p) => base + p),
      numberOfRuns: 3,
      settings: {
        chromeFlags: '--no-sandbox --headless=new',
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9, aggregationMethod: 'median-run' }],
        'categories:accessibility': ['error', { minScore: 1, aggregationMethod: 'median-run' }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median-run' }],
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: '.lighthouseci',
    },
  },
};
