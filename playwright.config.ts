import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4180);

/**
 * End-to-end tests of the built page (run `npm run build` first).
 * Uses the installed Google Chrome, so no Playwright browser download is needed.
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
    channel: 'chrome',
    headless: true,
  },
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `http://127.0.0.1:${port}/__e2e/hits`,
    reuseExistingServer: !process.env.CI,
    env: { E2E_PORT: String(port) },
  },
});
