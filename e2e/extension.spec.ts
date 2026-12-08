import { fileURLToPath } from 'node:url';
import { chromium, expect, test as base, type BrowserContext, type Page } from '@playwright/test';

/**
 * The built extension (npm run build:extension) loaded into Playwright's Chromium.
 * Chrome and Edge no longer load unpacked extensions from the command line, so this needs
 * `npx playwright install --no-shell chromium` once.
 */
const extensionDir = fileURLToPath(new URL('../apps/extension/.output/chrome-mv3', import.meta.url));

/** The part of the extension API these tests call inside the panel page */
declare const chrome: {
  runtime: { getManifest(): { permissions?: string[] } };
  sidePanel: { getPanelBehavior(): Promise<{ openPanelOnActionClick?: boolean }> };
};

const test = base.extend<{ context: BrowserContext; extensionId: string }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await use(new URL(worker.url()).host);
  },
});

/** The textarea in the panel section with this heading id */
const box = (page: Page, heading: string) => page.locator(`section[aria-labelledby="${heading}"] textarea`);

async function openPanel(page: Page, extensionId: string) {
  // The side panel page, opened in a tab: the toolbar button cannot be clicked from a test
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(page.getByRole('status')).toContainText('준비됨');
}

test('opens the side panel from the toolbar button and asks for no other permission', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const { permissions, behavior } = await page.evaluate(async () => ({
    permissions: chrome.runtime.getManifest().permissions,
    behavior: await chrome.sidePanel.getPanelBehavior(),
  }));
  expect(permissions).toEqual(['sidePanel']);
  expect(behavior.openPanelOnActionClick).toBe(true);
});

test('masks the example with the model and restores an AI answer', async ({ context, page, extensionId }) => {
  const external: string[] = [];
  context.on('request', (r) => {
    if (!r.url().startsWith('chrome-extension://')) external.push(r.url());
  });
  await openPanel(page, extensionId);
  await page.getByRole('button', { name: '예시' }).click();
  // Names are found by the model only, so this also shows the model runs from the extension's own files
  await expect(box(page, 'h-masked')).toHaveValue(/\[이름2\]/);
  const masked = await box(page, 'h-masked').inputValue();
  for (const value of ['이서연', '홍길동', '010-1234-5678', 'gildong.hong@example.com', '123456-78-901234', '독막로 999']) {
    expect(masked).not.toContain(value);
  }

  await page.getByRole('button', { name: '복사', exact: true }).first().click();
  await expect(page.locator('tbody')).toContainText('홍길동');

  await box(page, 'h-answer').fill('[이름2]는 [전화1]로 안내 문자를 받으시게 됩니다. [이름1]가 담당합니다. [이름9]도 참고');
  await expect(box(page, 'h-restored')).toHaveValue(
    '홍길동은 010-1234-5678로 안내 문자를 받으시게 됩니다. 이서연이 담당합니다. [이름9]도 참고',
  );
  expect(external).toEqual([]);
});

test('cannot send anything outside the extension', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  // connect-src 'self' in the extension's CSP stops the request before it leaves the browser.
  // no-cors, so that without the CSP the request would go out and succeed (CORS alone would not stop it).
  const result = await page.evaluate(async () => {
    const violation = new Promise<string>((resolve) => {
      document.addEventListener('securitypolicyviolation', (e) => resolve(e.effectiveDirective), { once: true });
    });
    const outcome = await fetch('https://example.com/', { mode: 'no-cors' }).then(
      () => 'sent',
      (err: Error) => err.name,
    );
    return { outcome, directive: outcome === 'sent' ? null : await violation };
  });
  expect(result).toEqual({ outcome: 'TypeError', directive: 'connect-src' });
});
