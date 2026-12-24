import { expect, test, type Page } from '@playwright/test';

// The page in English is only in a build made for it:
// HAHOE_ENGLISH=1 npm run build && HAHOE_ENGLISH=1 npx playwright test e2e/english.spec.ts --project=chrome
test.skip(!process.env.HAHOE_ENGLISH, 'the default build is in Korean only');
test.use({ locale: 'ko-KR' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
});

const speaks = (page: Page, language: 'ko' | 'en') => expect(page.locator('html')).toHaveAttribute('lang', language);
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('turns to the other language from the header at once, while only the example is there', async ({ page }) => {
  await speaks(page, 'ko');
  await expect(page.locator('#preview')).toContainText('[전화1]');
  await page.selectOption('#page-language', 'en');
  await speaks(page, 'en');
  await expect(page.locator('#preview')).toContainText('[PHONE1]');
  // Whoever reads this would expect it to mask English text
  await expect(page.locator('.lede')).toContainText('Korean personal data');
  expect(await fits(page)).toBe(true);
  await page.selectOption('#page-language', 'ko');
  await speaks(page, 'ko');
  expect(await fits(page)).toBe(true);
});

test('asks in the language asked for before it clears a text', async ({ page }) => {
  await page.fill('#answer', '답변입니다');
  await page.selectOption('#page-language', 'en');
  await expect(page.locator('#language-note')).toBeFocused();
  await expect(page.locator('#language-note')).toContainText('the text you typed');
  await page.keyboard.press('Escape');
  await speaks(page, 'ko');
  await expect(page.locator('#answer')).toHaveValue('답변입니다');

  await page.selectOption('#page-language', 'en');
  await page.getByRole('button', { name: 'Change now' }).click();
  await speaks(page, 'en');
  await expect(page.locator('#answer')).toHaveValue('');
});

test('follows the browser again once the settings are back to the default', async ({ page }) => {
  await page.click('#open-settings');
  await page.selectOption('#language', 'en');
  await speaks(page, 'en');
  await page.click('#open-settings');
  await page.selectOption('#language', '');
  await speaks(page, 'ko');
});
