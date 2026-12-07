import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4180);

/**
 * End-to-end tests of the built page (run `npm run build` first).
 * The chrome project uses the installed Google Chrome, so it needs no Playwright browser download.
 * firefox and webkit need `npx playwright install firefox webkit` first.
 * Tests share one server whose request counts they read, so they run one at a time.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 60_000 },
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    headless: true,
  },
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    // Playwright's WebKit, the engine of Safari. It is not Safari itself, least of all on Windows.
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `http://127.0.0.1:${port}/__e2e/hits`,
    reuseExistingServer: !process.env.CI,
    env: { E2E_PORT: String(port) },
  },
});
