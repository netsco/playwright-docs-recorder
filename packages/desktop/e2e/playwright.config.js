// Desktop e2e suite: run with `npm run test:e2e` from the repo root.
const { defineConfig } = require('@playwright/test');

const port = Number(process.env.E2E_FIXTURE_PORT || 8765);

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: '*.spec.js',
  // One Electron app per test; they share the fixture port, not app state.
  workers: 1,
  timeout: 60000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  outputDir: '../test-results/e2e',
  use: {
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/fixture-server.js',
    cwd: require('path').join(__dirname, '..'),
    url: `http://127.0.0.1:${port}/index.html`,
    reuseExistingServer: !process.env.CI,
    env: { E2E_FIXTURE_PORT: String(port) },
  },
});
