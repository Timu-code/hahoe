import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { openSettings } from './settings';

/** The page without the models, which these tests do not need */
const openWithRules = async (page: Page) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
};

const speaks = (page: Page, language: 'ko' | 'en') => expect(page.locator('html')).toHaveAttribute('lang', language);
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/**
 * Chooses in a list that opens the page again. The choice comes a moment after this step has answered: Playwright
 * repeats a step whose page went away before that, and on the next page the settings with their list are closed.
 */
const chooseAndReopen = async (page: Page, list: string, choice: string) => {
  await expect(page.locator(list)).toBeVisible();
  const opened = page.waitForEvent('load');
  await page.locator(list).evaluate((select: HTMLSelectElement, choice) => {
    setTimeout(() => {
      select.value = choice;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, choice);
  await opened;
};

test('turns to the other language from the header at once, while only the example is there', async ({ page }) => {
  await openWithRules(page);
  await speaks(page, 'ko');
  await expect(page.locator('#preview')).toContainText('[전화1]');
  await chooseAndReopen(page, '#page-language', 'en');
  await speaks(page, 'en');
  await expect(page.locator('#preview')).toContainText('[PHONE1]');
  // Whoever writes in another language has to know that it is not looked at
  await expect(page.locator('.lede')).toContainText('English and Korean text');
  expect(await fits(page)).toBe(true);
  await chooseAndReopen(page, '#page-language', 'ko');
  await speaks(page, 'ko');
  expect(await fits(page)).toBe(true);
});

test('a language picked from the open list asks about a text of one\'s own, with the page where it was', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || isMobile, 'Only here a test can pick from the open list with the keyboard');
  await openWithRules(page);
  await page.fill('#source', '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#preview')).toContainText('[전화1]');
  const down = await page.evaluate(() => {
    scrollTo({ top: 1500, behavior: 'instant' });
    return scrollY;
  });
  expect(down).toBeGreaterThan(1000);
  const list = (await page.locator('.languages').boundingBox())!;
  await page.mouse.click(list.x + list.width / 2, list.y + list.height / 2);
  for (const key of ['ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(key);
  // The list takes the focus back as it closes, which must not count as going on elsewhere
  await expect(page.locator('#language-ask .ghost')).toBeFocused();
  await expect(page.locator('#language-ask')).toContainText('Switch to English?');
  // Some room, as the boxes above may still change their height. The header used to move it by hundreds.
  expect(Math.abs((await page.evaluate(() => scrollY)) - down)).toBeLessThan(60);
  await page.click('#language-ask .primary');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('focus in the header leaves the page where it is', async ({ page }) => {
  await openWithRules(page);
  // Read in one go and without the smooth scroll, so that nothing else on the page can move it in between
  const moved = await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    return ['#page-language', '#theme'].map((id) => {
      scrollTo(0, 1500);
      const before = scrollY;
      document.querySelector<HTMLElement>(id)!.focus();
      return [before > 1000, scrollY - before];
    });
  });
  expect(moved).toEqual([[true, 0], [true, 0]]);
});

test('asks under the list, in the language asked for, before it clears a text', async ({ page }) => {
  await openWithRules(page);
  await page.fill('#answer', '답변입니다');
  const question = page.getByRole('alertdialog', { name: 'Switch to English?' });
  const ask = () => page.selectOption('#page-language', 'en');
  await ask();
  await expect(question).toContainText('The text you typed');
  await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(page.locator('#settings-sheet')).toBeHidden();
  await expect(question).toBeInViewport({ ratio: 1 });
  expect(await fits(page)).toBe(true);

  // Each way to say no leaves everything as it was, also for the next time the page opens
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(page.locator('#page-language')).toBeFocused();
  await ask();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await ask();
  await page.locator('#h-masked').click();
  await expect(question).toBeHidden();
  await ask();
  await question.getByRole('button', { name: 'Switch' }).focus();
  await page.locator('#answer').focus();
  await expect(question).toBeHidden();
  await expect(page.locator('#answer')).toHaveValue('답변입니다');
  await expect(page.locator('#page-language')).toHaveValue('');
  await page.reload();
  await speaks(page, 'ko');

  await page.fill('#answer', '답변입니다');
  await ask();
  await question.getByRole('button', { name: 'Switch' }).click();
  await speaks(page, 'en');
  await expect(page.locator('#answer')).toHaveValue('');
});

test('does not ask when there is only the example, also once it was copied', async ({ page }) => {
  await openWithRules(page);
  await expect(page.locator('#preview')).toContainText('[전화1]');
  await page.click('#copy-masked');
  await expect(page.locator('#shelf .tile')).not.toHaveCount(0);
  await chooseAndReopen(page, '#page-language', 'en');
  await speaks(page, 'en');
});

test('asks when only the mapping or the words always masked would be lost', async ({ page }) => {
  await openWithRules(page);
  const question = page.getByRole('alertdialog');
  // A value of the example is the user's own in another text
  const example = await page.locator('#source').inputValue();
  const phone = /010-\d{4}-\d{4}/.exec(example)![0];
  await page.fill('#source', `연락처는 ${phone}입니다`);
  await expect(page.locator('#preview')).toContainText('[전화1]입니다');
  await page.click('#copy-masked');
  await expect(page.locator('#shelf .tile')).toHaveCount(1);
  await page.fill('#source', '');
  await page.selectOption('#page-language', 'en');
  await expect(question).toBeVisible();

  await page.reload();
  await page.fill('#source', '');
  await openSettings(page, '찾기');
  await page.fill('#dictionary', '난초');
  await page.keyboard.press('Escape');
  await page.selectOption('#page-language', 'en');
  await expect(question).toBeVisible();
});

test('asks in the settings under their own list', async ({ page }) => {
  await openWithRules(page);
  await page.fill('#answer', '답변입니다');
  await openSettings(page, '화면');
  await page.selectOption('#language', 'en');
  await expect(page.locator('#language-note')).toContainText('the text you typed');
  await page.getByRole('button', { name: 'Change now' }).click();
  await speaks(page, 'en');
});

test('opens the privacy policy in the language of the page, and each one leads to the other', async ({ page, context }) => {
  await openWithRules(page);
  /** Follows a link that opens a tab, and says which policy is there */
  const policyBehind = async (name: string) => {
    const opened = context.waitForEvent('page');
    await page.getByRole('link', { name }).click();
    return opened;
  };
  const korean = await policyBehind('개인정보처리방침');
  await expect(korean.getByRole('heading', { level: 1 })).toHaveText('개인정보처리방침');
  await korean.close();

  await chooseAndReopen(page, '#page-language', 'en');
  const policy = await policyBehind('Privacy policy');
  const title = policy.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Privacy policy');
  await speaks(policy, 'en');
  for (const width of [1280, 360]) {
    await policy.setViewportSize({ width, height: 800 });
    expect(await fits(policy)).toBe(true);
  }
  await policy.getByRole('link', { name: '한국어' }).click();
  await expect(title).toHaveText('개인정보처리방침');
  await policy.getByRole('link', { name: 'English' }).click();
  await expect(title).toHaveText('Privacy policy');
  await policy.getByRole('link', { name: '하회 Hahoe' }).click();
  await expect(policy.locator('#panel-mask')).toBeVisible();
});

test('follows the browser again once the settings are back to the default', async ({ page }) => {
  await openWithRules(page);
  await openSettings(page, '화면');
  await chooseAndReopen(page, '#language', 'en');
  await speaks(page, 'en');
  await openSettings(page, 'Display');
  await chooseAndReopen(page, '#language', '');
  await speaks(page, 'ko');

  // The list in the header has the way back too, and stays where it is when that changes nothing
  await chooseAndReopen(page, '#page-language', 'en');
  await chooseAndReopen(page, '#page-language', '');
  await speaks(page, 'ko');
  await page.selectOption('#page-language', 'ko');
  await expect(page.locator('#page-language')).toHaveValue('ko');
  await expect(page.locator('#settings-sheet')).toBeHidden();
});

test.describe('with the models', () => {
  const downloaded = async (request: APIRequestContext) => {
    const hits: Record<string, number> = await (await request.get('/__e2e/hits')).json();
    // The folder of the English one is named after its revision as well
    const times = (language: 'ko' | 'en') =>
      Object.keys(hits).reduce((n, path) => (path.startsWith(`/models/Timu-code/hahoe-${language}-pii-ner`) && path.endsWith('.onnx') ? n + hits[path]! : n), 0);
    return { ko: times('ko'), en: times('en') };
  };
  /** Puts a text in the first box, which is masked below while it is written */
  const maskText = (page: Page, text: string) => page.fill('#source', text);
  const isReady = (page: Page) => expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');

  test.beforeEach(({ request }) => request.post('/__e2e/reset'));

  test('reads each text with the model of its own language, downloaded once a text needs it', async ({ page, request }) => {
    await page.addInitScript(() => localStorage.setItem('hahoe-visited', 'yes'));
    await page.goto('/');
    await isReady(page);
    expect(await downloaded(request)).toEqual({ ko: 1, en: 0 });

    // Whoever has Korean screens still gets English mail. The names are found by a model only.
    await maskText(page, 'Hi, this is Daniel Brooks from support.\nPlease send the check for Emily Carter to 214 Maple Street, Springfield, IL 62704.');
    await expect(page.locator('#preview')).toHaveText('Hi, this is [이름1] from support.\nPlease send the check for [이름2] to [주소1].');
    await isReady(page);
    expect(await downloaded(request)).toEqual({ ko: 1, en: 1 });

    await maskText(page, '정민준 고객님께 보낼 메일을 다듬어 줘.\n\nDear Emily Carter, thank you for waiting. Your refund will arrive on Friday.');
    await expect(page.locator('#preview')).toHaveText('[이름1] 고객님께 보낼 메일을 다듬어 줘.\n\nDear [이름2], thank you for waiting. Your refund will arrive on Friday.');
    expect(await downloaded(request)).toEqual({ ko: 1, en: 1 });
  });

  test.describe('in an English browser', () => {
    test.use({ locale: 'en-US' });

    test('masks its example with the model for English alone, and puts the answer back', async ({ page, request }) => {
      await page.goto('/');
      await speaks(page, 'en');
      const masked = /this is \[NAME1\]\. .* check to \[ADDRESS1\]\.\s.* call me at \[PHONE1\]\./;
      await expect(page.locator('#preview')).toHaveText(masked);
      await isReady(page);
      await expect(page.locator('#preview')).toHaveText(masked);
      expect(await downloaded(request)).toEqual({ ko: 0, en: 1 });

      await page.locator('#answer').scrollIntoViewIfNeeded();
      await expect(page.locator('#restored')).toContainText('Dear Emily Carter,');
      await expect(page.locator('#restored')).toContainText('check to 214 Maple Street, Springfield, IL 62704.');

      // A Korean text brings its model
      await maskText(page, '정민준 고객님께 010-9999-8888로 연락해 줘.');
      await expect(page.locator('#preview')).toHaveText('[NAME1] 고객님께 [PHONE1]로 연락해 줘.');
      expect(await downloaded(request)).toEqual({ ko: 1, en: 1 });
    });

    test('keeps the city and the state of an address that is masked in part', async ({ page }) => {
      await page.goto('/');
      await isReady(page);
      await openSettings(page, 'How values are replaced');
      await page.getByRole('switch', { name: 'Keep the city and state of an address' }).check();
      await page.keyboard.press('Escape');
      await expect(page.locator('#preview')).toContainText('check to [ADDRESS1], Springfield, IL [ZIPCODE1].');
      // Each part is a value of its own
      await page.locator('#preview mark', { hasText: '[ZIPCODE1]' }).click();
      await expect(page.locator('#preview')).toContainText('check to [ADDRESS1], Springfield, IL 62704.');
      await page.click('#copy-masked');
      await page.fill('#answer', 'We mailed it to [ADDRESS1], Springfield, IL 62704.');
      await expect(page.locator('#restored')).toHaveText('We mailed it to 214 Maple Street, Springfield, IL 62704.');
    });

    test('masks the kinds that are off at first once they are turned on', async ({ page }) => {
      await page.goto('/');
      await isReady(page);
      const text = 'Emily Carter, a sales manager at Northwind Logistics, flew to Chicago on March 3, 2026.';
      await maskText(page, text);
      await expect(page.locator('#preview')).toHaveText(text.replace('Emily Carter', '[NAME1]'));
      await openSettings(page, 'What to mask');
      for (const kind of ['Organization', 'Place', 'Date', 'Position']) await page.locator('#types').getByLabel(kind, { exact: true }).check();
      await page.keyboard.press('Escape');
      await expect(page.locator('#preview')).toHaveText('[NAME1], a [POSITION1] at [ORGANIZATION1], flew to [PLACE1] on [DATE1].');
    });

    test('writes made-up names and numbers once asked, and restores a name the AI shortened', async ({ page }) => {
      await page.goto('/');
      await isReady(page);
      await openSettings(page, 'How values are replaced');
      await page.getByRole('switch', { name: 'Made-up values' }).check();
      await page.keyboard.press('Escape');
      await expect(page.locator('#preview')).toHaveText(/this is [A-Z][a-z]+ [A-Z][a-z]+\. .*\sYou can call me at \d{3}-555-01\d\d\./);
      const [, first, last] = /this is (\w+) (\w+)/.exec(await page.locator('#preview').innerText())!;
      expect([first, last]).not.toContain('Emily');
      await page.click('#copy-masked');
      await page.fill('#answer', `Dear Ms. ${last},\nHi ${first}! ${last}, ${first}`);
      await expect(page.locator('#restored')).toHaveText('Dear Ms. Carter,\nHi Emily! Carter, Emily');
    });
  });
});

test('never shows the Korean page to a browser that asks for English', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  let go = () => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  await page.route('**/assets/main-*.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('h1')).toBeAttached();
  await expect(page.locator('h1')).toBeHidden();
  go();
  await expect(page.locator('h1')).toBeVisible();
  await speaks(page, 'en');
  await context.close();
});

test('shows the page as it is when its script does not come', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  await page.route('**/assets/main-*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await context.close();
});
