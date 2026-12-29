import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { ENGLISH_PATHS } from '@hahoe/en/model-files';
import { notice, openProgram, press, type Fake } from './program';
import { openSettings } from './settings';

// The window of the Windows program in a build with English, which holds the model for Korean and downloads the other one:
//   export HAHOE_ENGLISH=1 TAURI_ENV_PLATFORM=windows E2E_DIST=dist-program
//   npm run build -w @hahoe/web -- --outDir dist-program && npx playwright test e2e/desktop-english.spec.ts --project=chrome
test.skip(!process.env.HAHOE_ENGLISH || !process.env.E2E_DIST, 'needs the page as the program holds it, with English');
test.use({ viewport: { width: 404, height: 661 } });

const TEXT = 'Please call Emily Carter at 212-555-0147 about the late delivery.';
const masked = (name: number, phone: number) => `Please call [이름${name}] at [전화${phone}] about the late delivery.`;
const DOWNLOADING = '영어 탐지 모델을 받는 중입니다';
const MISSED = '영어 탐지 모델을 아직 받지 못해 영어 이름과 주소는 놓쳤을 수 있습니다. 보내기 전에 확인하세요.';
/** The files of the model, in the order of their names */
const FILES = [...ENGLISH_PATHS.keys()].sort();

const DEMO_SITE = 'https://timu-code.github.io/hahoe/';
const webPublic = fileURLToPath(new URL('../apps/web/public/', import.meta.url));
/** A stand-in for the demo site, which the tests never reach. It gives its files, cannot be reached, or does not answer yet. */
async function demoSite(context: BrowserContext, state: 'up' | 'down' | 'slow') {
  const pathOf = (route: Route) => route.request().url().slice(DEMO_SITE.length);
  const answer = async (route: Route) => {
    if (state === 'slow') site.waiting.push(route);
    else if (state === 'down') await route.abort('internetdisconnected');
    else await route.fulfill({ path: join(webPublic, pathOf(route)), headers: { 'access-control-allow-origin': '*' } });
  };
  const site = {
    asked: [] as string[],
    waiting: [] as Route[],
    /** From now on it is like this, also for what still waits */
    async turn(now: typeof state) {
      state = now;
      for (const route of site.waiting.splice(0)) await answer(route);
    },
  };
  // The address it moves to, asked when the other fails, is not there yet
  await context.route('https://hahoe.timu.kr/**', (route) => route.abort('internetdisconnected'));
  await context.route(`${DEMO_SITE}**`, (route) => {
    site.asked.push(pathOf(route));
    return answer(route);
  });
  return site;
}

/** The notices since the last press, but for the one a slow PC gets while it reads the text */
const said = async (page: Page) => {
  const titles = await page.evaluate(() => (window as unknown as { fake: Fake }).fake.calls.flatMap(([, args]) => (args?.note ? [args.note.title] : [])));
  return titles.filter((title) => title !== '개인정보를 찾는 중입니다');
};

/** Presses the shortcut and goes on at once. Each press has a higher number than the one before. */
const tap = (page: Page, id: number, text: string) =>
  page.evaluate(
    ([id, text]) => {
      const { fake } = window as unknown as { fake: Fake };
      fake.calls = [];
      void fake.hear.mask!({ payload: { id, text, busy: false } });
    },
    [id, text] as const,
  );
/** What the page asked the program for, in this order */
const asked = (page: Page) => page.evaluate(() => (window as unknown as { fake: Fake }).fake.calls.map(([command]) => command));
/** The numbers of the presses whose text was pasted, in this order */
const pasted = (page: Page) => page.evaluate(() => (window as unknown as { fake: Fake }).fake.pasted);

test.describe('with Korean screens', () => {
  test.use({ locale: 'ko-KR' });

  test('downloads the model for English with the first English text, and never again', async ({ context, page }) => {
    const site = await demoSite(context, 'slow');
    await openProgram(page);
    expect(await asked(page)).not.toContain('speak_english');
    expect((await press(page, 'mask', '담당자는 강하늘 님입니다.'))[0]).toEqual(['paste', { id: 7, text: '담당자는 [이름1] 님입니다.' }]);
    expect(site.asked).toEqual([]);

    const first = press(page, 'mask', TEXT);
    await expect.poll(() => said(page)).toEqual([DOWNLOADING]);
    await site.turn('up');
    expect(await first).toEqual([
      ['paste', { id: 7, text: masked(2, 1) }],
      notice('mask', '2곳을 가려 붙여넣었습니다', '이름 1, 전화 1'),
    ]);
    expect(site.asked.sort()).toEqual(FILES);
    expect((await press(page, 'restore', 'I called [이름2] at [전화1].'))[0]).toEqual(['copy', { id: 7, text: 'I called Emily Carter at 212-555-0147.' }]);

    // The program starts again without a connection. Its numbers go on, so that an answer from before never gets another value.
    await site.turn('down');
    await page.close();
    const next = await context.newPage();
    await openProgram(next);
    expect((await press(next, 'mask', TEXT))[0]).toEqual(['paste', { id: 7, text: masked(3, 2) }]);
    expect(site.asked).toHaveLength(FILES.length);
  });

  test('pastes nothing the first time the model cannot be downloaded, and then goes on without it', async ({ context, page }) => {
    const site = await demoSite(context, 'down');
    await openProgram(page);
    expect(await press(page, 'mask', TEXT)).toEqual([notice('fail', '붙여넣지 않았습니다', '영어 탐지 모델을 받지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.')]);
    await expect(page.locator('#shelf li')).toHaveCount(0);

    // Some networks never let it through. The one for Korean is there, and the rules read English as well.
    const [paste, warning] = await press(page, 'mask', TEXT);
    expect(paste).toEqual(['paste', { id: 7, text: expect.stringContaining('at [전화1] about') }]);
    expect(warning).toEqual(notice('warn', expect.stringContaining('붙여넣었습니다'), MISSED));
    await expect(page.locator('#recent-note')).toHaveText(MISSED);
    // Also when the user has to paste it, and when a value in it is left as it was
    expect((await press(page, 'mask', TEXT, { paste: 'unread' }))[1]).toEqual(notice('fail', '아직 붙여넣어지지 않았습니다', expect.stringContaining(MISSED)));
    await page.click('#recent-text mark:has-text("[전화1]")');
    await page.click('#recent-add');
    await expect(page.locator('#recent-note')).toContainText('다시 복사했습니다');
    await expect(page.locator('#recent-note')).toContainText(MISSED);
    await page.click('#tab-manual');
    await page.click('#reset');
    await page.click('#reset-yes');
    // A Korean text needs none of it
    expect((await press(page, 'mask', '담당자는 강하늘 님입니다.'))[1]).toEqual(notice('mask', '1곳을 가려 붙여넣었습니다', expect.any(String)));

    await site.turn('up');
    expect((await press(page, 'mask', TEXT))[0]).toEqual(['paste', { id: 7, text: expect.stringMatching(/^Please call \[이름\d\] at \[전화1\] about/) }]);
  });

  test('waits a minute for a slow download, and says so even without the notices', async ({ context, page }) => {
    const site = await demoSite(context, 'slow');
    await page.clock.install();
    await page.addInitScript(() => localStorage.setItem('hahoe-quiet', 'yes'));
    await openProgram(page);
    const pressed = press(page, 'mask', TEXT);
    await expect.poll(() => said(page)).toEqual([DOWNLOADING]);
    await page.clock.fastForward(50_000);
    expect(await said(page)).toEqual([DOWNLOADING]);
    await page.clock.fastForward(10_000);
    expect(await pressed).toEqual([notice('fail', '붙여넣지 않았습니다', '영어 탐지 모델을 아직 받고 있습니다. 잠시 뒤 다시 눌러 주세요.')]);

    // Later ones wait less, and then go on without it
    const again = press(page, 'mask', TEXT);
    await expect.poll(() => said(page)).toEqual([DOWNLOADING]);
    await page.clock.fastForward(5000);
    expect(await said(page)).toEqual([DOWNLOADING]);
    await page.clock.fastForward(5000);
    expect((await again)[1]).toEqual(notice('warn', expect.stringContaining('붙여넣었습니다'), MISSED));
    // All of them wait for the same download
    expect(site.waiting).toHaveLength(1);
  });

  test('lets go of a text that waits for the download with the next press, and when the user starts over', async ({ context, page }) => {
    const site = await demoSite(context, 'slow');
    await openProgram(page);
    await tap(page, 1, TEXT);
    await expect.poll(() => said(page)).toEqual([DOWNLOADING]);
    await tap(page, 2, '담당자는 강하늘 님입니다.');
    await expect.poll(() => said(page)).toEqual(['1곳을 가려 붙여넣었습니다']);

    await tap(page, 3, TEXT);
    await expect.poll(() => said(page)).toEqual([DOWNLOADING]);
    await page.click('#tab-manual');
    await page.click('#reset');
    await page.click('#reset-yes');
    await expect.poll(() => said(page)).toEqual([DOWNLOADING, '붙여넣지 않았습니다']);

    // Neither comes after all once the model is there
    await site.turn('up');
    await tap(page, 4, TEXT);
    await expect.poll(() => pasted(page)).toEqual([2, 4]);
  });

  test('goes on with the newest text when the one before it comes later', async ({ context, page }) => {
    const site = await demoSite(context, 'slow');
    await openProgram(page);
    await tap(page, 2, TEXT);
    await expect.poll(() => said(page)).toEqual([DOWNLOADING]);
    await tap(page, 1, '담당자는 강하늘 님입니다.');
    await site.turn('up');
    // The program itself refuses the older one
    await expect.poll(() => pasted(page)).toEqual([2, 1]);
  });

  test('says in the window what it downloads, and when it could not', async ({ context, page }) => {
    const site = await demoSite(context, 'slow');
    await openProgram(page);
    await page.click('#tab-manual');
    await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
    await page.fill('#source', TEXT);
    await expect(page.locator('#status')).toHaveAttribute('data-state', 'busy');
    await expect(page.locator('#status-tip')).toContainText('탐지 모델(18MB)을 받아 이\u00a0PC에 저장합니다.');
    await expect.poll(() => site.waiting.length).toBeGreaterThan(0);
    await site.turn('down');
    await expect(page.locator('#status')).toHaveAttribute('data-state', 'error');
    await expect(page.locator('#status-tip')).toContainText('영어 탐지 모델을 받지 못했습니다. 인터넷 연결을 확인하고 1분쯤 뒤에 글을 고치면 다시 받습니다.');
  });
});

test.describe('with Korean screens at first', () => {
  test.use({ locale: 'ko-KR' });

  test('changes the language at once while nothing is lost, and otherwise with the next start', async ({ page }) => {
    await openProgram(page, { firstStart: true });
    const reopened = async () => {
      await expect.poll(() => asked(page)).toContain('reopen');
      // As the program does
      await page.reload();
    };
    await page.selectOption('#guide-language', { label: 'English' });
    await reopened();
    await expect(page.locator('#guide h2').first()).toHaveText(/Keep the names here/);
    expect(await asked(page)).toContain('speak_english');
    await page.click('#guide-skip');

    await press(page, 'mask', '담당자는 강하늘 님입니다.');
    await openSettings(page, 'Display');
    await page.selectOption('#language', { label: '한국어' });
    await expect(page.locator('#language-note')).toHaveText('Hahoe를 끝내고 다시 켜면 바뀝니다.');
    expect(await asked(page)).not.toContain('reopen');
    await page.reload();
    await expect(page.locator('#recent-start h2')).toHaveText(/글을 복사하고/);
  });
});

test.describe('with English screens', () => {
  test.use({ locale: 'en-US' });

  test('downloads the model at the start, and has the one for Korean at hand', async ({ context, page, request }) => {
    const site = await demoSite(context, 'up');
    await openProgram(page);
    expect(await asked(page)).toContain('speak_english');
    // The browser opens it, from the demo site
    await expect(page.locator('footer a[href*="privacy"]')).toHaveAttribute('href', `${DEMO_SITE}privacy.en.html`);
    await expect.poll(() => site.asked.sort()).toEqual(FILES);
    expect((await press(page, 'mask', TEXT))[0]).toEqual(['paste', { id: 7, text: 'Please call [NAME1] at [PHONE1] about the late delivery.' }]);
    expect((await press(page, 'mask', '담당자는 강하늘 님입니다.'))[0]).toEqual(['paste', { id: 7, text: '담당자는 [NAME2] 님입니다.' }]);
    expect(site.asked).toHaveLength(FILES.length);
    // Its own files do not hold it
    for (const path of FILES) expect((await request.get(`/${path}`)).status()).toBe(404);
  });

  test('lets nothing through to any other site', async ({ page }) => {
    await openProgram(page);
    const refused = await page.evaluate(
      () =>
        new Promise((done) => {
          addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective), { once: true });
          void fetch('https://example.com/').then(() => done('sent'), () => {});
        }),
    );
    expect(refused).toBe('connect-src');
  });
});
