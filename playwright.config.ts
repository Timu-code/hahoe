import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4180);

/**
 * End-to-end tests of the built page (run `npm run build` first) and of the built extension
 * (run `npm run build:extension` first).
 * The chrome project uses the installed Google Chrome, so it needs no Playwright browser download.
 * firefox, webkit and iphone need `npx playwright install firefox webkit` first, and the extension and
 * android projects `npx playwright install --no-shell chromium`.
 * Tests share one server whose request counts they read, so they run one at a time.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 60_000 },
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // Browsers on the CI machines crash now and then (WebKit on macOS, loading the model). A failed test
  // runs once more there, and the report still lists it as flaky.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    headless: true,
    // The screens follow the browser. The tests in English say so themselves.
    locale: 'ko-KR',
    // Every step of the second try and what the page showed. CI keeps the file (ci.yml).
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chrome', testIgnore: 'extension/**', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'firefox', testIgnore: 'extension/**', use: { browserName: 'firefox' } },
    // Playwright's WebKit, the engine of Safari. It is not Safari itself, least of all on Windows.
    { name: 'webkit', testIgnore: 'extension/**', use: { browserName: 'webkit' } },
    // A phone's screen size, touch and user agent, emulated: not the phone itself, so installing,
    // sharing and switching apps are not covered.
    // Pixel 9 is the narrowest Android preset (360 px), so it is the first to show a layout that does not fit.
    { name: 'android', testIgnore: 'extension/**', use: { ...devices['Pixel 9'], channel: 'chromium' } },
    { name: 'iphone', testIgnore: 'extension/**', use: { ...devices['iPhone 15'] } },
    // Playwright's Chromium: Chrome and Edge no longer load unpacked extensions from the command line
    { name: 'extension', testMatch: 'extension/**/*.spec.ts', use: { browserName: 'chromium', channel: 'chromium' } },
  ],
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `http://127.0.0.1:${port}/__e2e/hits`,
    reuseExistingServer: !process.env.CI,
    env: { E2E_PORT: String(port) },
  },
});
