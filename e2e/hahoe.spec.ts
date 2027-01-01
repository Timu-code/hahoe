import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { lockMapping, MaskSession } from '@hahoe/core';
import { textFromFile } from '@hahoe/files';
import { ko } from '@hahoe/ko';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { hwpxParagraph, makeDocx, makeHwpx, wordParagraph } from '../packages/files/test/make-documents';
import { openSettings, turnTo } from './settings';

const MODEL = '/models/Timu-code/hahoe-ko-pii-ner/onnx/model_quantized.onnx';
const RUNTIME = '/ort/ort-wasm-simd-threaded.wasm';

async function hits(request: APIRequestContext): Promise<Record<string, number>> {
  return (await request.get('/__e2e/hits')).json();
}

async function waitUntilReady(page: Page) {
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
}

const SAMPLE = `안녕하세요, 고객지원팀 이서연입니다.
홍길동 고객님(010-1234-5678, gildong.hong@example.com)께서 3월 12일 주문 건의 환불을 요청하셨습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)
배송지: 서울특별시 마포구 독막로 999 3층
홍길동 고객님께 보낼 안내 메일 초안을 써 주세요.`;

/** Puts a text in the first box, which is masked below while it is written */
async function maskText(page: Page, text: string) {
  await page.fill('#source', text);
}

/** Puts an AI answer in the other box, which is restored below */
async function restoreText(page: Page, text: string) {
  await page.fill('#answer', text);
}

/** Mask a text and wait until the model has found the names (rules alone do not find them). */
async function maskSample(page: Page) {
  await maskText(page, SAMPLE);
  await expect(page.locator('#preview')).toContainText('[이름2]');
}

// Only a first visit opens on the example
test.beforeEach(async ({ page, request }) => {
  await request.post('/__e2e/up');
  await request.post('/__e2e/reset');
  await page.addInitScript(() => localStorage.setItem('hahoe-visited', 'yes'));
});

test('plays the example on the first visit only, masked as the model masks it', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto('/');
  const masked = '아래 고객 문의에 보낼 답장을 써 줘. 안녕하세요, 지난주에 환불을 신청한 [이름1]입니다. 환불은 국민은행 [계좌번호1] 계좌로 부탁드려요. 연락은 [전화1]로 주세요.';
  await expect(page.locator('#preview')).toHaveText(masked);
  await expect(page.locator('#shelf li')).toHaveCount(3);

  // An answer to it comes in by itself, restored, but not before it can be seen
  await page.waitForTimeout(3000);
  await expect(page.locator('#answer')).toHaveValue('');
  await page.locator('#answer').scrollIntoViewIfNeeded();
  await expect(page.locator('#restored')).toContainText('김철수 고객님, 안녕하세요. 말씀하신 국민은행 123456-78-901234 계좌로 환불해 드리겠습니다.');
  await expect(page.locator('#restored-count')).toHaveText('3곳을 되돌렸습니다');

  await page.reload();
  await expect(page.locator('#source')).toBeVisible();
  await expect(page.locator('#source')).toHaveValue('');
  // With the model in place the same text comes out the same
  await waitUntilReady(page);
  await page.click('#example');
  await expect(page.locator('#preview')).toHaveText(masked);
  await page.locator('#answer').scrollIntoViewIfNeeded();
  await expect(page.locator('#restored')).toContainText('김철수 고객님, 안녕하세요.');
  // The example is only there to look at: a text of one's own starts from an empty box, and its answer goes too
  await page.click('#clear-source');
  for (const box of ['#source', '#answer']) await expect(page.locator(box)).toHaveValue('');
  await context.close();
});

test('masks the example, then restores an AI answer with fitting particles', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskSample(page);

  await expect(page.locator('#shelf')).toContainText('독막로 999');
  await expect(page.locator('#shelf [inert]')).toHaveCount(0);
  const masked = await page.locator('#preview').innerText();
  for (const value of ['이서연', '홍길동', '010-1234-5678', 'gildong.hong@example.com', '123456-78-901234', '독막로 999']) {
    expect(masked).not.toContain(value);
  }

  await page.click('#copy-masked');
  await expect(page.locator('#shelf')).toContainText('홍길동');

  // The AI picks particles from the placeholders ([이름2]는, [이름1]가); restoring must fix them.
  await restoreText(page, '[이름2]는 [전화1]로 안내 문자를 받으시게 됩니다. [이름1]가 담당합니다. [이름9]도 참고');
  await expect(page.locator('#restored')).toHaveText(
    '홍길동은 010-1234-5678로 안내 문자를 받으시게 됩니다. 이서연이 담당합니다. [이름9]도 참고',
  );
  await expect(page.locator('#restored-count')).toHaveText('3곳을 되돌렸습니다');
  await expect(page.locator('#restore-note')).toHaveText('대응표에 없는 자리표시자는 그대로 두었습니다: [이름9]');
  // The answer as it came stays above
  await expect(page.locator('#answer')).toHaveValue('[이름2]는 [전화1]로 안내 문자를 받으시게 됩니다. [이름1]가 담당합니다. [이름9]도 참고');
});

test('shows an edited text masked only once it has been scanned', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskSample(page);

  await expect(page.locator('#preview mark.held')).toHaveCount(0);
  const before = await page.locator('#preview').textContent();
  // Shift every offset and redraw in one go, so the new scan cannot have ended
  const seen = await page.evaluate(() => {
    const source = document.querySelector<HTMLTextAreaElement>('#source')!;
    source.value = '안녕하세요 ' + source.value;
    source.dispatchEvent(new Event('input'));
    const boxes = document.querySelectorAll<HTMLInputElement>('#types input[type=checkbox]');
    const box = boxes[boxes.length - 1]!;
    for (let i = 0; i < 2; i++) {
      box.checked = !box.checked;
      box.dispatchEvent(new Event('change'));
    }
    const preview = document.querySelector<HTMLElement>('#preview')!;
    getSelection()!.selectAllChildren(preview);
    const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
    preview.dispatchEvent(copy);
    return {
      copyDisabled: document.querySelector<HTMLButtonElement>('#copy-masked')!.disabled,
      shown: preview.textContent,
      copied: copy.clipboardData!.getData('text/plain'),
      prevented: copy.defaultPrevented,
    };
  });
  // Old spans laid over the new text would leave pieces visible, and a text not scanned yet must not be copied:
  // until then the masked text of before stays, and nobody takes it for the new one
  expect(seen).toEqual({ copyDisabled: true, shown: before, copied: '', prevented: true });

  await expect(page.locator('#copy-masked')).toBeEnabled();
  await expect(page.locator('#preview')).toContainText('안녕하세요 안녕하세요, 고객지원팀 [이름1]입니다');
});

test('copies every value masked, also while some still move to the mapping', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  const copied = await page.evaluate(async () => {
    const preview = document.querySelector<HTMLElement>('#preview')!;
    const source = document.querySelector<HTMLTextAreaElement>('#source')!;
    source.value = '김 과장 010-1234-5678, 이 대리 010-2222-3333';
    source.dispatchEvent(new Event('input'));
    while (!preview.querySelector('mark.held')) await new Promise((r) => setTimeout(r));
    const moving = preview.textContent;
    getSelection()!.selectAllChildren(preview);
    const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
    preview.dispatchEvent(copy);
    return { moving, text: copy.clipboardData!.getData('text/plain') };
  });
  expect(copied.moving).toContain('010-2222-3333');
  expect(copied.text).toBe('김 과장 [전화1], 이 대리 [전화2]');
});

test('marks a value in the mapping and its placeholder while the pointer is on the other', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskText(page, '김민수 고객님(010-1234-5678)께, 김민수 고객님 앞으로');
  const tile = page.locator('#shelf .tile', { hasText: '김민수' });
  const marks = page.locator('#preview mark');
  const twins = page.locator('#preview .twin, #shelf .twin');
  await tile.hover();
  await expect(twins).toHaveText(['[이름1]', '[이름1]']);
  await marks.nth(1).hover();
  await expect(twins).toHaveText([/^010-1234-5678/]);
  // The value and the placeholder in the row are marked, not the row itself
  const row = page.locator('#shelf .twin');
  await expect(row).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const colour = (part: Locator) => part.evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect.poll(async () => (await colour(row.locator('small'))) === (await colour(marks.nth(1)))).toBe(true);
  // Pressed, the value leaves the mapping, and nothing stays marked
  await marks.nth(1).click();
  await page.locator('h1').first().hover();
  await expect(twins).toHaveCount(0);
  await marks.first().focus();
  await page.keyboard.press('End');
  await expect(twins).toHaveText(['[이름1]', /^김민수/]);
});

test('the drawings and the numbers wait until they are seen, and then show everything', async ({ page }) => {
  await page.goto('/');
  const shown = (selector: string) => page.locator(selector).evaluateAll((all) => all.every((el) => getComputedStyle(el).opacity === '1'));
  const stage = page.locator('#stage');
  await expect(stage).toHaveClass(/waits/);
  await stage.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(stage).not.toHaveClass(/waits/);
  await expect.poll(() => shown('#stage .window:not([hidden]) *')).toBe(true);
  await page.getByRole('button', { name: '휴대폰에서도 씁니다' }).click();
  await expect(page.locator('#stage .phone')).toBeVisible();
  await expect.poll(() => shown('#stage .phone, #stage .phone :not([hidden], [hidden] *)')).toBe(true);
  await page.locator('.meter').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(() => shown('.tally *')).toBe(true);
  await expect(page.locator('.waits')).toHaveCount(0);
});

test('the drawn phone shows the time where the visitor is, and goes on', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await context.newPage();
  await page.clock.install({ time: new Date('2026-12-29T06:07:30Z') });
  await page.goto('/');
  const clock = page.locator('#phone-clock');
  await expect(clock).toHaveText('3:07');
  await page.clock.runFor(31_000);
  await expect(clock).toHaveText('3:08');
  await context.close();
});

test('the tabs of the drawn phone change its screen', async ({ page }) => {
  await page.goto('/');
  await page.locator('#jobs button').last().click();
  const phone = page.locator('.phone');
  await expect(phone.locator('.bubble:visible').last()).toContainText('[이름1]');
  await phone.locator('.phone-tabs > span').last().click();
  await expect(phone.locator('.bubble:visible').last()).toContainText('이서연 님, 예약이');
  await expect.poll(() => phone.locator('.phone-view:visible *').evaluateAll((all) => all.every((el) => getComputedStyle(el).opacity === '1'))).toBe(true);
  await phone.locator('.phone-tabs > span').first().click();
  await expect(phone.locator('.bubble:visible').last()).toContainText('[이름1]');
});

test('each kind that can be masked in part says what the AI still sees, or that it is not masked at all', async ({ page }) => {
  await page.goto('/');
  await page.click('#open-settings');
  const nav = page.locator('#settings-parts > nav');
  await nav.getByRole('button', { name: '바꾸는 방식' }).click();
  await expect(page.locator('#partial-address-hint')).toHaveText('시·군·구는 AI에게 그대로 보입니다. 예: 서울 마포구 [주소1]');
  const year = page.locator('#partial-birthdate');
  await expect(page.locator('#partial-birthdate-hint')).toHaveText('태어난 해는 AI에게 그대로 보입니다. 예: 1990년 [생년월일1]');
  await nav.getByRole('button', { name: '가릴 종류' }).click();
  await page.locator('#types').getByLabel('생년월일').uncheck();
  await nav.getByRole('button', { name: '바꾸는 방식' }).click();
  await expect(year).toBeDisabled();
  await expect(year).toHaveAccessibleDescription('‘가릴 종류’에서 꺼 두어 지금은 쓸 수 없습니다.');
});

test('the tab of the extension shows the keys first, what they did, and marks what belongs together', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has no room for the tabs');
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }));
  await page.goto('/');
  await page.click('#place-chrome');
  const panel = page.locator('#on-chrome');
  await expect(panel.locator('.told').first()).toHaveText(/^⌘V/);
  await expect(panel.locator('.soon')).toHaveCount(0, { timeout: 15_000 });
  await panel.locator('.tile').first().hover();
  await expect(panel.locator('.talk .twin')).toHaveText(['[이름1]', '[이름1]', '최유나']);
});

test('the numbers are there when coming up from the bottom, before the bar above them is on the screen', async ({ page }) => {
  await page.goto('/');
  const rows = page.locator('.tally dl div');
  await page.locator('footer').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await rows.last().evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await expect(page.locator('.meter')).not.toBeInViewport();
  await expect.poll(() => rows.evaluateAll((all) => all.every((el) => getComputedStyle(el).opacity === '1')), { timeout: 10_000 }).toBe(true);
});

test('moves nothing when the system asks for no motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await waitUntilReady(page);
  await maskText(page, '김민수 고객님(010-1234-5678)께');
  await page.locator('.wordmark').first().hover();
  await page.click('#copy-masked');
  await page.locator('#shelf .tile').first().hover();
  await expect(page.locator('#preview .twin')).toHaveCount(1);
  await expect(page.locator('.drawn, .waits')).toHaveCount(0);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await page.locator('.wordmark .bracket').first().evaluate((el) => getComputedStyle(el).transform)).toBe('none');
});

test('values moving to the mapping and back are never cut off by the next one', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hahoe-model', 'off');
    // Counts the flights, and those whose element left the page before they were done
    const w = window as unknown as { flights: number; cut: number };
    w.flights = w.cut = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      w.flights++;
      animation.onfinish = () => {
        if (!this.isConnected) w.cut++;
      };
      return animation;
    };
  });
  await page.goto('/');
  await maskText(page, '번호 010-1234-5678, 010-2222-3333, 010-4444-5555, 메일 a@example.com');
  // Each has its place in the mapping from the start, so nothing there moves aside
  const shelf = page.locator('#shelf');
  await expect(page.locator('#shelf li')).toHaveCount(4);
  const height = await shelf.evaluate((el) => el.clientHeight);
  await expect(page.locator('#shelf li:not([inert])')).toHaveCount(4);
  expect(await shelf.evaluate((el) => el.clientHeight)).toBe(height);
  await restoreText(page, '[전화1], [전화2], [전화3], [이메일1]로 알려 주세요');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678, 010-2222-3333, 010-4444-5555, a@example.com으로 알려 주세요');
  await expect(page.locator('#panel-restore .count')).toHaveText('4곳을 되돌렸습니다');
  await page.waitForTimeout(900);
  const { flights, cut } = await page.evaluate(() => {
    const w = window as unknown as { flights: number; cut: number };
    return { flights: w.flights, cut: w.cut };
  });
  expect(flights).toBeGreaterThan(4);
  expect(cut).toBe(0);
});

test('a value has its background from the moment it leaves the text', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    new MutationObserver((changes) => {
      for (const li of changes.map((c) => c.target as HTMLElement)) if (!li.inert) seen.push(getComputedStyle(li.querySelector('.tile-value')!).backgroundColor);
    }).observe(document.querySelector('#shelf')!, { subtree: true, attributeFilter: ['inert'] });
  });
  await maskText(page, '번호 010-1234-5678');
  await expect(page.locator('#shelf li:not([inert])')).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(['rgb(251, 230, 178)']);
});

test('unmasking a value while others come back leaves the answer and its count as the mapping has them', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '번호 010-1234-5678, 010-2222-3333');
  await expect(page.locator('#shelf li:not([inert])')).toHaveCount(2);
  await page.evaluate(() => {
    const answer = document.querySelector<HTMLTextAreaElement>('#answer')!;
    answer.value = '[전화1], [전화2]';
    answer.dispatchEvent(new Event('input'));
    document.querySelectorAll<HTMLElement>('#preview mark')[1]!.click();
  });
  await expect(page.locator('#restored')).toHaveText('010-1234-5678, [전화2]');
  await page.waitForTimeout(1200);
  await expect(page.locator('#restored')).toHaveText('010-1234-5678, [전화2]');
  await expect(page.locator('#restored-count')).toHaveText('1곳을 되돌렸습니다');
});

test('tiles still moving go on from where they are when the mapping changes again', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '010-1111-1111, a@example.com, 900101-1234567, 국민은행 110-123-456789');
  await expect(page.locator('#shelf li:not([inert])')).toHaveCount(4);
  const { way, jump } = await page.evaluate(async () => {
    const last = document.querySelector('#shelf li:last-child')!;
    // Looked up each time, since a click draws the marks anew
    const mark = (i: number) => document.querySelectorAll<HTMLElement>('#preview mark')[i]!;
    const at = () => last.getBoundingClientRect();
    const from = (b: DOMRect) => Math.round(Math.hypot(at().left - b.left, at().top - b.top));
    mark(0).click();
    // Held on its way, so a slow machine finds the tile in the same place
    const move = last.getAnimations().at(-1)!;
    move.pause();
    move.currentTime = 30;
    const before = at();
    mark(1).click();
    const jump = from(before);
    await new Promise((r) => setTimeout(r, 600));
    return { way: from(before), jump };
  });
  await expect(page.locator('#shelf li')).toHaveCount(2);
  expect(way).toBeGreaterThan(20);
  expect(jump).toBeLessThan(2);
});

test('values on their way to the mapping never widen the page of a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.addInitScript(() => {
    localStorage.setItem('hahoe-model', 'off');
    const seen = Object.assign(window, { widest: 0, flown: false });
    const look = () => {
      seen.widest = Math.max(seen.widest, document.documentElement?.scrollWidth ?? 0);
      seen.flown ||= [...document.querySelectorAll('#shelf .tile')].some((el) => el.getAnimations().length > 0);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goto('/');
  // The value at the right end of the text goes to the left, under it
  await maskText(page, '아래 고객 문의에 보낼 답장을 써 줘. 환불은 국민은행 123456-78-901234 계좌로 부탁드려요. 연락은 010-1234-5678로 주세요.');
  await expect(page.locator('#shelf li:not([inert])')).toHaveCount(2);
  await page.waitForFunction(() => [...document.querySelectorAll('#shelf .tile')].every((el) => el.getAnimations().length === 0));
  const seen = await page.evaluate(() => {
    const { widest, flown } = window as unknown as { widest: number; flown: boolean };
    return { widest, flown };
  });
  expect(seen).toEqual({ widest: 390, flown: true });
});

test('the picture of the question fits its window on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await page.getByRole('button', { name: '보내기 전에 알려 줍니다' }).click();
  const over = await page.locator('.ask:visible').first().evaluate((el) => {
    const edge = el.getBoundingClientRect().right;
    return Math.max(...[...el.querySelectorAll('p:last-child span')].map((s) => s.getBoundingClientRect().right - edge));
  });
  expect(over).toBeLessThanOrEqual(0);
});

test('masks a word the detection missed once it is selected', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '새벽 프로젝트 담당자 번호는 010-1234-5678입니다. 새벽 프로젝트는 비밀입니다.');
  const add = page.locator('#add-word');
  await expect(page.locator('#shelf li:not([inert])')).toHaveCount(1);
  await expect(add).toBeHidden();

  const select = (from: number, to: number) =>
    page.locator('#preview').evaluate((el, [from, to]) => getSelection()!.setBaseAndExtent(el.firstChild!, from!, el.firstChild!, to!), [from, to]);
  await select(0, 7);
  await expect(add).toHaveText('‘새벽 프로젝트’ 항상 가리기');
  await add.click();
  await expect(page.locator('#preview')).toHaveText('[비공개1] 담당자 번호는 [전화1]입니다. [비공개1]는 비밀입니다.');
  await expect(page.locator('#shelf')).toContainText('새벽 프로젝트');
  await expect(add).toBeHidden();
  // It joins the words always masked, so it can be taken out again
  await openSettings(page, '찾기');
  await expect(page.locator('#dictionary')).toHaveValue('새벽 프로젝트');
});

test('turns a value off from the mapping and on again from the text', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '번호 010-1234-5678, 다시 010-1234-5678, 메일 a@example.com');
  await expect(page.locator('#shelf li')).toHaveCount(2);
  await page.locator('#shelf button', { hasText: '010-1234-5678' }).click();
  await expect(page.locator('#preview')).toHaveText('번호 010-1234-5678, 다시 010-1234-5678, 메일 [이메일1]');
  await expect(page.locator('#shelf li')).toHaveCount(1);
  await expect(page.locator('#found-count')).toHaveText('3곳 중 1곳 가림');
  // Focus follows the value into the text, where Enter masks it again
  await expect(page.locator('#preview mark').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#preview')).toHaveText('번호 [전화1], 다시 [전화1], 메일 [이메일1]');

  // A value already sent stays in the mapping, so its answer can still be restored
  await page.click('#copy-masked');
  await page.locator('#shelf button', { hasText: '010-1234-5678' }).click();
  await expect(page.locator('#shelf .kept')).toContainText('010-1234-5678');
  await restoreText(page, '[전화1]로 연락하세요');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678로 연락하세요');
});

test('a pasted text is shown masked at once, and a scan outlived by an edit changes nothing', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test write to the clipboard');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.evaluate(() => navigator.clipboard.writeText('연락처는 010-1234-5678입니다.'));
  await page.focus('#source');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.locator('#preview')).toHaveText('연락처는 [전화1]입니다.');

  // A scan under way is dropped once the text is edited, so the text shown is always the one in the box
  await page.fill('#source', '첫 글 010-1111-2222');
  await page.waitForTimeout(190);
  await page.fill('#source', '둘째 글 010-3333-4444');
  await expect(page.locator('#preview')).toHaveText('둘째 글 [전화1]');
  await expect(page.locator('#shelf')).toContainText('010-3333-4444');
});

test('a pasted answer gets back the placeholders that an AI site turned into a link', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '이메일: hong@example.com, 연락처: 010-1234-5678');
  await expect(page.locator('#preview')).toContainText('[전화1]');
  for (const where of ['#answer', 'body']) {
    await page.locator('#answer').fill('');
    await page.evaluate((where) => {
      const paste = new ClipboardEvent('paste', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
      // Firefox drops what is in the data before it becomes part of the event
      paste.clipboardData!.setData('text/plain', '이메일1로 보내세요');
      paste.clipboardData!.setData('text/html', '<a href="https://chatgpt.com/[%EC%A0%84%ED%99%941]">이메일1</a>로 보내세요');
      const at = document.querySelector<HTMLElement>(where)!;
      at.focus();
      at.dispatchEvent(paste);
    }, where);
    await expect(page.locator('#answer')).toHaveValue('[이메일1]([전화1])로 보내세요');
    await expect(page.locator('#restored')).toHaveText('hong@example.com(010-1234-5678)로 보내세요');
  }
});

test('asks before clearing the mapping and keeps it when the question is turned down', async ({ page }) => {
  await page.goto('/');
  // Nothing to copy yet
  await expect(page.locator('#copy-masked')).toBeHidden();
  await expect(page.locator('#copy-restored')).toBeHidden();
  await expect(page.locator('#reset')).toBeHidden();
  await maskText(page, '010-1234-5678로 연락 주세요');
  await expect(page.locator('#preview')).toContainText('[전화1]');
  // The copy button is off for a moment while the text is scanned again with the model
  await waitUntilReady(page);
  await expect(page.locator('#copy-masked')).toBeEnabled();
  await page.click('#copy-masked');
  await expect(page.locator('#shelf')).toContainText('010-1234-5678');

  // The question takes focus; Escape turns it down and gives focus back
  await page.click('#reset');
  await expect(page.locator('#reset-confirm')).toBeVisible();
  await expect(page.locator('#reset-no')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#reset-confirm')).toBeHidden();
  await expect(page.locator('#reset')).toBeFocused();
  await expect(page.locator('#shelf')).toContainText('010-1234-5678');

  await page.click('#reset');
  await page.click('#reset-yes');
  await expect(page.locator('#shelf li')).toHaveCount(0);
  await expect(page.locator('#mapping-empty')).toBeVisible();
  await expect(page.locator('#source')).toHaveValue('');
  await expect(page.locator('#source')).toBeFocused();
});

test('follows the system theme until one is chosen, then keeps the choice', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, colorScheme: 'dark' });
  const page = await context.newPage();
  const root = page.locator('html');
  await page.goto('/');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#theme')).toHaveAttribute('aria-pressed', 'true');

  await page.click('#theme');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#theme')).toHaveAttribute('aria-pressed', 'false');

  // Choosing the system's theme again means following the system again
  await page.click('#theme');
  // The page turns a moment after the press (fadeOver), and would undo a change of the system that comes before that
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');

  // The settings can keep the theme that the system shows now, whatever it shows later
  await openSettings(page, '화면');
  await page.selectOption('#look', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.selectOption('#look', '');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await context.close();
});

test('links a privacy policy that keeps the chosen theme and loads nothing from other origins', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, colorScheme: 'dark' });
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  context.on('request', (r) => {
    if (!r.url().startsWith(origin) && !/^(blob|data):/.test(r.url())) foreign.push(r.url());
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.click('#theme');
  const opened = context.waitForEvent('page');
  await page.getByRole('link', { name: '개인정보처리방침' }).click();
  const policy = await opened;
  await expect(policy.getByRole('heading', { level: 1 })).toHaveText('개인정보처리방침');
  await expect(policy.locator('html')).toHaveAttribute('data-theme', 'light');
  // A column in the middle, not text against the edge of the window
  const { left, right } = await policy.locator('main').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: innerWidth - r.right };
  });
  expect(left).toBeGreaterThanOrEqual(16);
  expect(Math.abs(left - right)).toBeLessThanOrEqual(16);
  await policy.getByRole('link', { name: '하회 Hahoe' }).click();
  await expect(policy.locator('#panel-mask')).toBeVisible();
  expect(foreign).toEqual([]);
  await context.close();
});

test('sends nothing to other origins and keeps the model worker under the page CSP', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  page.context().on('request', (r) => {
    const url = r.url();
    if (!url.startsWith(origin) && !/^(blob|data):/.test(url)) foreign.push(url);
  });

  await page.goto('/');
  await waitUntilReady(page);
  await maskSample(page);
  expect(foreign).toEqual([]);

  // The model worker must be a blob worker: only those inherit the CSP of the page's <meta> tag.
  expect(page.workers().map((w) => w.url())).toEqual([expect.stringMatching(/^blob:/)]);
  const verdict = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const code =
          "self.addEventListener('securitypolicyviolation', (e) => postMessage('blocked by ' + e.violatedDirective));" +
          "fetch('http://127.0.0.1:9/').catch(() => {});";
        const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
        worker.onmessage = (e) => resolve(String(e.data));
        setTimeout(() => resolve('not blocked'), 5000);
      }),
  );
  expect(verdict).toBe('blocked by connect-src');
});

test.describe('without a service worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('still downloads the model once', async ({ page, request }) => {
    await page.goto('/');
    await waitUntilReady(page);
    await maskSample(page);
    expect((await hits(request))[MODEL]).toBe(1);
  });

  test('warns under the masked text when the model cannot be loaded', async ({ page, request }) => {
    await request.post('/__e2e/hide-model');
    await page.goto('/');
    await expect(page.locator('#status')).toHaveAttribute('data-state', 'error');
    await maskText(page, SAMPLE);
    await expect(page.locator('#preview')).toContainText('[전화1]');
    await expect(page.locator('#masked-note')).toContainText('이름·주소 등은 대부분 놓칩니다');
  });
});

test('loads the model although the service worker never finishes installing', async ({ page }) => {
  await page.clock.install();
  // As when a file it saves never arrives
  await page.addInitScript(() => {
    ServiceWorkerContainer.prototype.register = async () => {
      Object.assign(window, { asked: true });
      return { installing: new EventTarget(), active: null } as unknown as ServiceWorkerRegistration;
    };
  });
  await page.goto('/');
  await page.waitForFunction(() => 'asked' in window);
  await page.clock.fastForward(30_000);
  await waitUntilReady(page);
});

test('downloads the model and runtime once, then opens and detects offline', async ({ page, request }) => {
  await page.goto('/');
  await waitUntilReady(page);
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const first = await hits(request);
  expect(first[MODEL]).toBe(1);
  expect(first[RUNTIME]).toBe(1);

  await request.post('/__e2e/reset');
  await page.reload();
  await waitUntilReady(page);
  // The browser may still check the service worker (sw.js) for updates. Nothing else should reach the server.
  const updateCheck = /^\/sw\.js$/;
  expect(Object.keys(await hits(request)).filter((p) => !updateCheck.test(p))).toEqual([]);

  await request.post('/__e2e/down');
  await page.reload();
  await waitUntilReady(page);
  await maskSample(page);
});

test('says that it goes on without a connection, so that anyone can try it', async ({ page, context }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await expect(page.locator('#status-tip')).toContainText('인터넷을 끊고 글을 넣어도 그대로 가려지니');
  await maskText(page, '김철수 님 번호는 010-1234-5678입니다.');
  await expect(page.locator('#masked-note')).toHaveText('놓친 말이 있으면 그 말을 선택해 더할 수 있습니다.');

  await context.setOffline(true);
  await expect(page.locator('#status-title')).toHaveText('인터넷 없이 준비됨');
  // Masked before, so nothing is said about it
  await expect(page.locator('#masked-note')).not.toContainText('인터넷');
  await maskText(page, '이영희 님 메일은 minjun.kim@example.com입니다.');
  await expect(page.locator('#preview')).toContainText('[이메일1]');
  await expect(page.locator('#masked-note')).toHaveText('인터넷 연결 없이 가렸습니다. 놓친 말이 있으면 그 말을 선택해 더할 수 있습니다.');

  await context.setOffline(false);
  await expect(page.locator('#status-title')).toHaveText('탐지 모델 준비됨');
  // Masked anew with a connection, so it is no longer true
  await openSettings(page, '찾기');
  await page.locator('#dictionary').fill('메일은');
  await page.keyboard.press('Escape');
  await expect(page.locator('#preview')).toContainText('[비공개1]');
  await expect(page.locator('#masked-note')).not.toContainText('인터넷');
});

test('turns the model off and on again, and keeps the choice on this device', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await openSettings(page, '찾기');
  const model = page.getByRole('switch', { name: '이름과 주소를 탐지 모델로 찾기' });
  await model.uncheck();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'off');
  await expect(page.locator('#options-meta')).toHaveText('24종류 가림, 탐지 모델 끔');
  // The worker is stopped, so the model's memory is freed
  await expect.poll(() => page.workers().length).toBe(0);
  await page.keyboard.press('Escape');
  await maskText(page, SAMPLE);
  await expect(page.locator('#preview')).toContainText('[전화1]');
  await expect(page.locator('#preview')).toContainText('고객지원팀 이서연입니다');
  await expect(page.locator('#masked-note')).toContainText('탐지 모델을 꺼서');

  await page.reload();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'off');
  await openSettings(page, '찾기');
  await expect(model).not.toBeChecked();

  await model.check();
  await waitUntilReady(page);
  await expect(page.locator('#options-meta')).toHaveText('24종류 가림');
  await page.keyboard.press('Escape');
  await maskSample(page);
});

test('never downloads the model or the runtime while the model is off', async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'off');
  // Once the service worker controls the page, it has saved all it saves on install
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await maskText(page, SAMPLE);
  await expect(page.locator('#preview')).toContainText('[전화1]');
  const fetched = Object.keys(await hits(request));
  expect(fetched.filter((p) => p.startsWith('/models/') || p.startsWith('/ort/'))).toEqual([]);
});

test('describes the app to install, with icons that open offline', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const url = new URL(href!, page.url()).href;
  const manifest = await (await request.get(url)).json();
  expect(manifest).toMatchObject({ name: 'Hahoe 하회', short_name: 'Hahoe', lang: 'en', start_url: './', scope: './', display: 'standalone' });
  // Shared text would reach the server whenever the service worker is gone
  expect(manifest.share_target).toBeUndefined();
  expect(manifest.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes} ${i.purpose ?? 'any'}`)).toEqual([
    '192x192 any',
    '512x512 any',
    '512x512 maskable',
  ]);
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  for (const src of [...manifest.icons.map((i: { src: string }) => new URL(i.src, url).href), new URL(apple!, page.url()).href]) {
    expect((await request.get(src)).headers()['content-type']).toBe('image/png');
  }

  // Saved with the page, so the installed app opens without a network
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await request.post('/__e2e/down');
  expect(await page.evaluate((u) => fetch(u).then((r) => r.ok), url)).toBe(true);
});

test('the header leads to how it is used and how well it finds, and marks the place once there', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has no room for these links');
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  for (const [name, heading] of [['쓰는 법', '#h-how'], ['정확도', '#h-numbers']] as const) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    // The brackets are only drawn, so the link is still read by its name
    const link = page.getByRole('link', { name, exact: true });
    await link.hover();
    await expect.poll(() => link.evaluate((el) => getComputedStyle(el, '::before').opacity)).toBe('1');
    await link.click();
    await expect(page.locator(heading)).toHaveClass('arrived');
    await expect(page.locator(heading)).toBeInViewport();
    await expect(page.locator(heading)).not.toHaveClass('arrived');
  }
});

test('no link takes the page away, with the text and the mapping in it', async ({ page }) => {
  await page.goto('/');
  const same = await page.locator('a[href]').evaluateAll((links) =>
    (links as HTMLAnchorElement[]).filter((a) => !a.getAttribute('href')!.startsWith('#') && a.target !== '_blank').map((a) => a.href),
  );
  expect(same).toEqual([]);
});

test('the numbers on the page are those of the last evaluation', async ({ page }) => {
  const results = await readFile(new URL('../eval/results/kdpii-test.md', import.meta.url), 'utf8');
  const [, rate, full, part, missed, wrong] = results.match(/\| 규칙\+모델 \| ([\d.]+%) \((\d+)\) \| (\d+) \| (\d+) \| (\d+) \|/)!;
  const v1 = await readFile(new URL('../eval/results/v1.md', import.meta.url), 'utf8');
  const [, hardRate, hardFull] = v1.match(/\| 규칙\+모델 \| ([\d.]+%) \((\d+)\)/)!;
  const left = Number(part) + Number(missed);
  await page.goto('/');
  const numbers = page.locator('#numbers');
  await expect(numbers).toContainText(`${Number(full) + left}곳 가운데 ${left}곳을 놓치거나 일부만`);
  await expect(numbers).toContainText(`${full} (${rate})`);
  await expect(numbers).toContainText(`${wrong}곳`);
  await expect(numbers).toContainText(hardRate!);
  await expect(numbers).toContainText(`가운데 ${hardFull}곳`);
  // The kinds add up to all that was not masked in full
  const kinds = await numbers.locator('.tally-kinds > div:first-child .n').allTextContents();
  expect(kinds.reduce((sum, n) => sum + parseInt(n), 0)).toBe(left);
});

test('links the source code from the header, in a tab of its own', async ({ page }) => {
  await page.goto('/');
  const link = page.locator('header').getByRole('link', { name: 'GitHub에서 소스 코드 보기' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'https://github.com/Timu-code/hahoe');
  await expect(link).toHaveAttribute('target', '_blank');
});

test('offers the extension and the program on a computer, and the page as an app on a phone', async ({ page, isMobile }) => {
  await page.goto('/');
  await expect(page.locator('.closing .on-computer')).toBeVisible({ visible: !isMobile });
  await expect(page.locator('.for-windows')).toBeVisible({ visible: !isMobile });
  await expect(page.locator('footer .on-phone')).toBeVisible({ visible: isMobile });
  await expect(page.locator('header .store')).toBeVisible({ visible: !isMobile });
  if (!isMobile) return;
  // Until the browser offers to install the page, the words say how to do it by hand
  await expect(page.locator('#install-end')).toBeHidden();
  await expect(page.locator('#install-how')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => {} })));
  await expect(page.locator('#install-end')).toBeVisible();
  await expect(page.locator('#install-how')).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(page.locator('#install-end')).toBeHidden();
  await expect(page.locator('#install-how')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('hands out the command that installs the program, the same one everywhere', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A phone is not offered the program');
  await page.goto('/');
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void (document.body.dataset.copied = text);
  });
  await page.click('#copy-command');
  await expect(page.locator('#copy-command')).toHaveText('복사됨');
  const command = (await page.locator('body').getAttribute('data-copied'))!;
  expect(command).toMatch(/^irm https:\S+\/install\.ps1 \| iex$/);
  const read = (file: string) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  for (const file of ['README.md', 'README.en.md']) expect(await read(file), file).toContain(command);
  // The program gets the same file, and runs it with the language of its screens
  expect(await read('apps/desktop/src-tauri/src/main.rs')).toContain(`(${command.replace(' | iex', '')})`);

  // Not copied: the note says so, and the command can be selected with one click
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('refused'));
    document.execCommand = () => false;
  });
  await expect(page.locator('#copy-command')).toHaveText('명령 복사');
  await page.click('#copy-command');
  await expect(page.locator('#command-note')).toHaveText('복사하지 못했습니다. 글을 선택해 직접 복사해 주세요.');
  await page.click('#install-command');
  expect(await page.evaluate(() => getSelection()!.toString())).toBe(command);
});

test('says so when the browser would not copy, instead of 복사됨', async ({ page, isMobile }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskText(page, '연락처는 010-1234-5678입니다.');
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('refused'));
    document.execCommand = () => false;
  });
  await page.click('#copy-masked');
  await expect(page.locator('#masked-note')).toHaveText('복사하지 못했습니다. 글을 선택해 직접 복사해 주세요.');
  await expect(page.locator('#copy-masked')).toHaveText(isMobile ? '가린 글 복사' : '복사');

  // What to copy by hand is the restored answer, not the one as it came, and its own warning stays
  await restoreText(page, '[전화1]과 [전화9]');
  await page.click('#copy-restored');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678과 [전화9]');
  await expect(page.locator('#restore-note')).toContainText('복사하지 못했습니다');
  await expect(page.locator('#restore-note')).toContainText('대응표에 없는 자리표시자는 그대로 두었습니다: [전화9]');
  await page.evaluate(() => (document.execCommand = () => true));
  await page.click('#copy-restored');
  await expect(page.locator('#restore-note')).not.toContainText('복사하지 못했습니다');
});

test('asks for a star once, after an answer of the visitor was copied', async ({ page, isMobile }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {};
  });
  await maskText(page, '연락처는 010-1234-5678입니다.');
  const star = page.locator('#star-note');
  // Nothing came back in this one
  await restoreText(page, '확인했습니다.');
  await page.click('#copy-restored');
  await expect(star).toBeHidden();
  await restoreText(page, '[전화1]로 전화하세요.');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678로 전화하세요.');
  await expect(star).toBeHidden();
  await page.click('#copy-restored');
  await expect(star).toHaveText('도움이 됐다면 GitHub에 별을 남겨 주세요');
  // Beside the conversation on a computer, under the answer on a phone
  await expect(page.locator(isMobile ? '#message-restored #star-note' : '.mapping #star-note')).toBeVisible();
  await expect(star.getByRole('link')).toHaveAttribute('href', 'https://github.com/Timu-code/hahoe');
  await restoreText(page, '[전화1]');
  await expect(star).toBeHidden();
  await page.click('#copy-restored');
  await expect(star).toBeHidden();
});

test('says that names follow while the model is on its way', async ({ page, request }) => {
  await request.post('/__e2e/hold/ko');
  await page.goto('/');
  await maskText(page, '담당자는 이서연입니다. 연락처는 010-1234-5678입니다.');
  await expect(page.locator('#preview')).toHaveText('담당자는 이서연입니다. 연락처는 [전화1]입니다.');
  await expect(page.locator('#masked-note')).toHaveText(/준비되면 이름과 주소도 이어서 가립니다/);
  await request.post('/__e2e/let/ko');
  await expect(page.locator('#preview')).toHaveText('담당자는 [이름1]입니다. 연락처는 [전화1]입니다.');
  await expect(page.locator('#masked-note')).not.toHaveText(/준비되면/);
});

test('asks to copy again when more was found after the copy', async ({ page, request }) => {
  await request.post('/__e2e/hold/ko');
  await page.goto('/');
  await maskText(page, '담당자는 이서연입니다. 연락처는 010-1234-5678입니다.');
  const copy = page.locator('#copy-masked');
  await copy.click();
  await expect(copy).toHaveClass(/soft/);
  await request.post('/__e2e/let/ko');
  await expect(page.locator('#masked-note')).toHaveText('복사한 뒤 1곳을 더 가렸습니다. 다시 복사해 주세요.');
  await expect(copy).not.toHaveClass(/soft/);
  await copy.click();
  await expect(page.locator('#masked-note')).toContainText('AI 채팅에 붙여넣고, 받은 답변을 아래 AI 답변에 넣으세요.');
});

test('a text pasted into the example takes its place, and its answer goes', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test write to the clipboard');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await waitUntilReady(page);
  await page.click('#example');
  // The text pushes the answer down as it comes in
  await expect(page.locator('#preview')).toContainText('[전화1]');
  await page.locator('#answer').scrollIntoViewIfNeeded();
  await expect(page.locator('#restored')).toContainText('김철수 고객님, 안녕하세요.');
  await page.evaluate(() => navigator.clipboard.writeText('민서야, 내일 과제 같이 하자.'));
  await page.focus('#source');
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.locator('#source')).toHaveValue('민서야, 내일 과제 같이 하자.');
  await expect(page.locator('#answer')).toHaveValue('');
});

test('a text pasted beside the boxes goes into the one it belongs to', async ({ page, context, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || isMobile, 'Only Chromium lets a test write to the clipboard, and a phone has no keyboard');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await waitUntilReady(page);
  const pasteOnPage = async (text: string) => {
    await page.evaluate((t) => ((document.activeElement as HTMLElement).blur(), navigator.clipboard.writeText(t)), text);
    await page.keyboard.press('ControlOrMeta+V');
  };
  await page.click('#example');
  // The text pushes the answer down as it comes in
  await expect(page.locator('#preview')).toContainText('[전화1]');
  await page.locator('#answer').scrollIntoViewIfNeeded();
  await expect(page.locator('#restored')).toContainText('김철수 고객님, 안녕하세요.');
  // What came with the page is called so
  await expect(page.locator('#h-source')).toHaveText('고객 문의 예시', { useInnerText: true });
  await expect(page.locator('#h-answer')).toHaveText('미리 써 둔 답변', { useInnerText: true });

  await pasteOnPage('연락처는 010-1234-5678입니다.');
  await expect(page.locator('#source')).toHaveValue('연락처는 010-1234-5678입니다.');
  await expect(page.locator('#answer')).toHaveValue('');
  await expect(page.locator('#preview')).toHaveText('연락처는 [전화1]입니다.');
  await expect(page.locator('#h-source')).toHaveText('내 글', { useInnerText: true });
  await expect(page.locator('#h-answer')).toHaveText('AI 답변', { useInnerText: true });

  await pasteOnPage('[전화1]로 연락하세요.');
  await expect(page.locator('#source')).toHaveValue('연락처는 010-1234-5678입니다.');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678로 연락하세요.');

  // A text that was there comes back with Ctrl+Z
  await pasteOnPage('메일은 minjun.kim@example.com입니다.');
  await expect(page.locator('#preview')).toContainText('[이메일1]');
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(page.locator('#source')).toHaveValue('연락처는 010-1234-5678입니다.');
});

test('the mark over the headline never shows a value of the visitor\'s own text', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await page.evaluate(() => {
    const inside = document.querySelector('#face b')!;
    const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
    new MutationObserver(() => seen.push(inside.textContent!)).observe(inside, { childList: true, characterData: true, subtree: true });
  });
  await maskText(page, '담당자는 이서연입니다.');
  await expect(page.locator('#shelf')).toContainText('이서연');
  await expect.poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toContain('이름1');
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).not.toContain('이서연');
});

test('a value left readable in one text is masked again in the next', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskText(page, '대표번호는 010-1234-5678입니다.');
  await page.locator('#preview mark').click();
  await expect(page.locator('#preview')).toHaveText('대표번호는 010-1234-5678입니다.');
  // Still readable while the same text is written on
  await page.locator('#source').press('End');
  await page.keyboard.insertText(' 참고하세요.');
  await expect(page.locator('#preview')).toHaveText('대표번호는 010-1234-5678입니다. 참고하세요.');
  await page.click('#clear-source');
  await maskText(page, '이서연 고객님 번호는 010-1234-5678입니다.');
  await expect(page.locator('#preview')).toHaveText('[이름1] 고객님 번호는 [전화1]입니다.');
});

test('offers to install the app only when the browser can', async ({ page }) => {
  await page.goto('/');
  const install = page.getByRole('button', { name: '앱 설치' });
  await expect(install).toBeHidden();
  // Chrome and Edge fire this once the page can be installed; other browsers never do
  await page.evaluate(() => {
    const ready = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {
        (window as unknown as { prompted: boolean }).prompted = true;
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(ready);
  });
  await install.focus();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
  // The browser's dialog opens once per prompt, so the button goes, and focus stays in the header
  await expect(install).toBeHidden();
  await expect(page.locator('#theme')).toBeFocused();
});

test('drops text shared to an app installed before 0.8.0, which never reaches the server', async ({ page, request, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium browsers posted shares');
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await request.post('/__e2e/reset');
  const action = new URL('/share', page.url()).href;
  // Android posts from outside the app, as this form on a blank page does. The app's own page allows no forms.
  await page.goto('about:blank');
  await page.evaluate((action) => {
    const form = Object.assign(document.createElement('form'), { method: 'post', action });
    form.append(Object.assign(document.createElement('input'), { name: 'text', value: '연락처는 010-1234-5678입니다.' }));
    document.body.append(form);
    form.submit();
  }, action);
  await expect(page.locator('#source')).toHaveValue('');
  expect(new URL(page.url()).pathname).toBe('/');
  expect(Object.keys(await hits(request))).not.toContain('/share');
});

test('runs the model in a cross-origin isolated page once the service worker serves it', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  // The site sends no isolation headers, so the first visit runs the model on one thread
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(false);
  await page.reload();
  await waitUntilReady(page);
  // The service worker adds them (src/sw.ts), so ONNX Runtime may use several threads from now on
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await maskSample(page);
});

test('says what the closed options hold and goes back to the default kinds', async ({ page }) => {
  await page.goto('/');
  const meta = page.locator('#options-meta');
  const back = page.getByRole('button', { name: '기본값으로 되돌리기' });
  await expect(meta).toHaveText('24종류 가림');

  await openSettings(page, '가릴 종류');
  await expect(back).toBeHidden();
  const name = page.getByRole('group', { name: '다른 정보와 합치면 사람을 특정하는 정보' }).getByRole('checkbox', { name: '이름' });
  await name.uncheck();
  await turnTo(page, '찾기');
  await page.getByRole('textbox', { name: '항상 가릴 말' }).fill('새벽 프로젝트, 한빛상사');
  await expect(meta).toHaveText('23종류와 말 2개 가림');
  // So does the list of the parts
  const list = page.getByRole('navigation', { name: '설정' });
  await expect(list).toContainText('탐지 모델 켬, 항상 가릴 말 2개');
  await expect(list).toContainText('23종류');
  await turnTo(page, '가릴 종류');

  await back.click();
  await expect(name).toBeChecked();
  await expect(back).toBeHidden();
  await expect(meta).toHaveText('24종류와 말 2개 가림');
  await expect(page.getByRole('checkbox', { name: '주민번호' })).toBeFocused();
});

test('masks a birth date in part once asked, and restores an answer that names it in English', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskText(page, '생년월일: 1990년 3월 5일');
  await expect(page.locator('#preview')).toHaveText('생년월일: [생년월일1]');

  await openSettings(page, '바꾸는 방식');
  const partial = page.getByRole('switch', { name: '생년월일은 태어난 해 남기기' });
  await partial.check();
  await expect(page.locator('#preview')).toHaveText('생년월일: 1990년 [생년월일1]');
  // Masking in part means nothing for a kind that is not masked
  await turnTo(page, '가릴 종류');
  await page.getByRole('checkbox', { name: '생년월일', exact: true }).uncheck();
  await turnTo(page, '바꾸는 방식');
  await expect(partial).toBeDisabled();
  await turnTo(page, '가릴 종류');
  await page.getByRole('checkbox', { name: '생년월일', exact: true }).check();

  await page.keyboard.press('Escape');
  await page.click('#copy-masked');
  await restoreText(page, 'Born on 1990년 [BIRTHDATE1], or [생년월일1]');
  await expect(page.locator('#restored')).toHaveText('Born on 1990년 3월 5일, or 3월 5일');
  await expect(page.locator('#restore-note')).toBeHidden(); // it is a value of this text, not of an earlier one
  await openSettings(page, '바꾸는 방식');
  await page.getByRole('button', { name: '기본값으로 되돌리기' }).click();
  await expect(partial).not.toBeChecked();
});

test('writes made-up values once asked, and restores a name the AI shortened', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskText(page, '홍길동 고객님(010-1234-5678)이 오셨다. 홍길동은 단골이다.');
  await expect(page.locator('#preview')).toHaveText('[이름1] 고객님([전화1])이 오셨다. [이름1]은 단골이다.');

  await openSettings(page, '바꾸는 방식');
  const box = page.getByRole('switch', { name: '가명으로 바꾸기' });
  await box.check();
  await page.keyboard.press('Escape');
  await expect(page.locator('#preview')).toHaveText(/^([가-힣]{3}) 고객님\(010-0000-\d{4}\)이 오셨다\. \1은 단골이다\.$/);
  const name = (await page.locator('#preview').innerText()).slice(0, 3);
  await expect(page.locator('#shelf .tile').first()).toHaveText(`홍길동 ${name}`);

  await page.click('#copy-masked');
  await restoreText(page, `${name} 고객님께. ${name.slice(1)} 님은 단골이십니다. ${name[0]} 고객님, 고맙습니다. [이름1]`);
  await expect(page.locator('#restored')).toHaveText('홍길동 고객님께. 길동 님은 단골이십니다. 홍 고객님, 고맙습니다. 홍길동');

  await openSettings(page, '바꾸는 방식');
  await page.getByRole('button', { name: '기본값으로 되돌리기' }).click();
  await expect(box).not.toBeChecked();
});

test('explains the detection status in a tooltip that Escape closes', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  const tip = page.getByRole('tooltip');
  await expect(tip).toBeHidden();
  await page.locator('#status').focus();
  await expect(tip).toContainText('이름과 주소처럼 문맥을 봐야 하는 값은 탐지 모델로 찾습니다');
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
});

test('keeps the found values to one tab stop and moves between them with arrow keys', async ({ page, browserName }) => {
  // Safari on macOS moves Tab between text boxes only, unless "Press Tab to highlight each item" is on;
  // Option+Tab moves through every item
  const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  await page.goto('/');
  await waitUntilReady(page);
  await maskSample(page);
  const values = page.locator('#preview mark');
  await expect(page.locator('#preview mark.held')).toHaveCount(0);
  await page.locator('#copy-masked').focus();
  await page.keyboard.press(`Shift+${tab}`);
  await expect(values.first()).toBeFocused();
  await expect(page.locator('#preview-hint')).toContainText('화살표 키');

  await page.keyboard.press('ArrowRight');
  await expect(values.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(values.last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(values.last()).toHaveAttribute('aria-pressed', 'false');

  // One Tab leaves the values, and coming back lands on the one used last
  await page.keyboard.press(tab);
  await expect(page.locator('#copy-masked')).toBeFocused();
  await page.keyboard.press(`Shift+${tab}`);
  await expect(values.last()).toBeFocused();
});

test('keeps no copy of the text once the page reloads', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#preview')).toHaveText('연락처는 [전화1]입니다.');
  await restoreText(page, '[전화1]로 연락드리겠습니다.');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678로 연락드리겠습니다.');
  // Without autocomplete="off", Firefox puts the text back after a reload
  await page.reload();
  for (const box of ['#source', '#answer']) await expect(page.locator(box)).toHaveValue('');
  for (const shown of ['#preview', '#restored', '#shelf']) await expect(page.locator(shown)).toHaveText('');
});

test('reads the text out of a Word, Hangul or text file, and says how to open what it cannot read', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  const source = page.locator('#source');
  const note = page.locator('#source-note');

  const word = '담당자 연락처는 010-1234-5678입니다.';
  const chooser = page.waitForEvent('filechooser');
  await page.click('#open-file');
  await (await chooser).setFiles({ name: '회의록.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(makeDocx(wordParagraph(word))) });
  await expect(source).toHaveValue(word);
  await expect(page.locator('#preview')).toHaveText('담당자 연락처는 [전화1]입니다.');
  await expect(note).toHaveText(`회의록.docx에서 글 ${word.length}자를 꺼냈습니다.`);
  await expect(note).toHaveAttribute('data-warn', 'false');

  const hangul = makeHwpx({ section0: hwpxParagraph('회신은 010-2222-3333으로') });
  await page.locator('#file-input').setInputFiles({ name: '공문.hwpx', mimeType: 'application/octet-stream', buffer: Buffer.from(hangul) });
  await expect(page.locator('#preview')).toHaveText('회신은 [전화1]으로');

  // An HWP file is named and explained, and the text in the box stays
  const compound = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  await page.locator('#file-input').setInputFiles({ name: '보고서.hwp', mimeType: 'application/octet-stream', buffer: compound });
  await expect(note).toHaveText(/^HWP 파일은 아직 읽지 못합니다\./);
  await expect(note).toHaveAttribute('data-warn', 'true');
  await expect(source).toHaveValue('회신은 010-2222-3333으로');

  // A file dropped on the box opens the same way, and editing the text clears the note
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['메모 010-9876-5432'], '메모.txt', { type: 'text/plain' }));
    document.querySelector('#preview')!.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#preview')).toHaveText('메모 [전화1]');
  await source.press('End');
  await source.pressSequentially('!');
  await expect(note).toBeHidden();
});

test('saves the opened file masked, and puts its placeholders in the mapping', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  const save = page.locator('#save-masked');
  const note = page.locator('#file-note');
  await maskText(page, SAMPLE);
  await expect(save).toBeHidden();

  const docx = makeDocx(wordParagraph('담당자 연락처는 010-1234-5678입니다.'), { extra: { 'word/media/image1.png': new Uint8Array([1]) } });
  // The second number is in the name only
  const name = '회의록 010-1234-5678_02-345-6789.docx';
  await page.locator('#file-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(docx) });
  await expect(page.locator('#preview')).toHaveText('담당자 연락처는 [전화1]입니다.');
  const download = page.waitForEvent('download');
  await save.click();
  const file = await download;
  // WebKit on macOS gives the name with its Hangul broken into letters (NFD)
  expect(file.suggestedFilename().normalize('NFC')).toBe('회의록 [전화1]_[전화2] (가림).docx');
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect((await textFromFile({ name: file.suggestedFilename(), bytes })).text).toBe('담당자 연락처는 [전화1]입니다.');
  await expect(note).toHaveText(/^가린 파일을 저장했습니다\. 그림 1개는 그대로 들어 있어/);
  await expect(note).toHaveAttribute('data-warn', 'true');
  await expect(page.locator('#shelf')).toContainText('010-1234-5678');

  // Edited, the text is no longer the file's
  await page.locator('#source').press('End');
  await page.locator('#source').pressSequentially('!');
  await expect(save).toBeHidden();
  await expect(note).toBeHidden();
});

test('does not save a file whose names were found only while it was being made', async ({ page, request }) => {
  // The model for English is needed for the name of the file alone
  for (const l of ['ko', 'en']) await request.post(`/__e2e/hold/${l}`);
  await page.goto('/');
  const file = { name: 'Quarterly report of the team.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(makeDocx(wordParagraph('담당자는 이서연입니다. 연락처는 010-1234-5678입니다.'))) };
  await page.locator('#file-input').setInputFiles(file);
  await expect(page.locator('#preview')).toHaveText('담당자는 이서연입니다. 연락처는 [전화1]입니다.');
  let saved = 0;
  page.on('download', () => saved++);
  await page.click('#save-masked');
  await request.post('/__e2e/let/ko');
  await expect(page.locator('#preview')).toHaveText('담당자는 [이름1]입니다. 연락처는 [전화1]입니다.');
  await request.post('/__e2e/let/en');
  await expect(page.locator('#file-note')).toHaveText(/앞 파일은 저장하지 않았습니다/);
  expect(saved).toBe(0);
  // Saved again, the name is masked in it as well
  const download = page.waitForEvent('download');
  await page.click('#save-masked');
  const bytes = new Uint8Array(await readFile(await (await download).path()));
  expect((await textFromFile({ name: file.name, bytes })).text).toBe('담당자는 [이름1]입니다. 연락처는 [전화1]입니다.');
});

test('does not save a file under a name that was looked at before the model came', async ({ page, request }) => {
  await request.post('/__e2e/hold/ko');
  await page.goto('/');
  // The text of the file has no name, only what it is called
  const file = { name: '담당자는 이서연입니다.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(makeDocx(wordParagraph('연락처는 010-1234-5678입니다.'))) };
  await page.locator('#file-input').setInputFiles(file);
  await expect(page.locator('#preview')).toHaveText('연락처는 [전화1]입니다.');
  const early = page.waitForEvent('download');
  await page.click('#save-masked');
  expect((await early).suggestedFilename().normalize('NFC')).toContain('이서연');
  await expect(page.locator('#file-note')).toHaveText(/탐지 모델 없이 규칙으로만/);
  await request.post('/__e2e/let/ko');
  await waitUntilReady(page);
  const late = page.waitForEvent('download');
  await page.click('#save-masked');
  expect((await late).suggestedFilename().normalize('NFC')).toBe('담당자는 [이름1]입니다 (가림).docx');
});

test('saves a file with a value masked in part only', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await openSettings(page, '바꾸는 방식');
  await page.getByRole('switch', { name: /태어난 해/ }).check();
  await page.keyboard.press('Escape');
  const docx = makeDocx(wordParagraph('생년월일: 1990년 3월 5일'));
  await page.locator('#file-input').setInputFiles({ name: '신청서.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(docx) });
  await expect(page.locator('#preview')).toHaveText('생년월일: 1990년 [생년월일1]');
  const download = page.waitForEvent('download');
  await page.click('#save-masked');
  const bytes = new Uint8Array(await readFile(await (await download).path()));
  expect((await textFromFile({ name: '신청서.docx', bytes })).text).toBe('생년월일: 1990년 [생년월일1]');
});

test('a file that is still being read does not take the place of the example', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.locator('#file-input').setInputFiles('e2e/fixtures/inquiry.pdf');
  await expect(page.locator('#source-note')).not.toBeEmpty();
  await page.click('#example');
  const example = await page.locator('#source').inputValue();
  expect(example).not.toBe('');
  await page.waitForTimeout(5000);
  await expect(page.locator('#source')).toHaveValue(example);
  await expect(page.locator('#save-masked')).toBeHidden();
});

test('text dragged out of the masked text takes no value along', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#preview')).toHaveText('연락처는 [전화1]입니다.');
  await expect(page.locator('#preview mark.held')).toHaveCount(0);
  const dragged = await page.locator('#preview').evaluate((view) => {
    getSelection()!.selectAllChildren(view);
    const data = new DataTransfer();
    data.setData('text/html', view.innerHTML);
    view.dispatchEvent(new DragEvent('dragstart', { dataTransfer: data, bubbles: true, cancelable: true }));
    return { types: [...data.types], text: data.getData('text/plain') };
  });
  expect(dragged).toEqual({ types: ['text/plain'], text: '연락처는 [전화1]입니다.' });
});

test('puts the placeholders of a saved file in the mapping, whatever was changed during the save', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  /** The count goes on after starting over */
  const open = async (first: number) => {
    const docx = makeDocx(wordParagraph('대표 02-345-6789, 담당 010-1234-5678'));
    await page.locator('#file-input').setInputFiles({ name: '연락처.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(docx) });
    await expect(page.locator('#preview')).toHaveText(`대표 [전화${first}], 담당 [전화${first + 1}]`);
  };
  const phones = page.locator('#types').getByLabel('전화', { exact: true });
  /** Saves, and clicks this before the file is ready */
  const saveThen = (target: Locator) =>
    target.evaluate((el: HTMLElement) => {
      document.querySelector<HTMLElement>('#save-masked')!.click();
      el.click();
    });

  // The placeholders stay the same without this kind, so the file is saved and an answer about it can be restored
  await open(1);
  const download = page.waitForEvent('download');
  await saveThen(phones);
  await download;
  await expect(page.locator('#preview')).toHaveText('대표 02-345-6789, 담당 010-1234-5678');
  await restoreText(page, '[전화2]로 연락하세요');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678로 연락하세요');

  // With the first number shown, the second one takes its placeholder, and the file would come back wrong
  await page.click('#reset');
  await page.click('#reset-yes');
  await phones.evaluate((el: HTMLElement) => el.click());
  await open(3);
  await saveThen(page.locator('#preview mark').first());
  await expect(page.locator('#file-note')).toHaveText(/앞 파일은 저장하지 않았습니다/);
  await expect(page.locator('#preview')).toHaveText('대표 02-345-6789, 담당 [전화3]');

  // Made-up values switched on: the placeholders in the file still stand for the same numbers
  await page.click('#reset');
  await open(3);
  const another = page.waitForEvent('download');
  await saveThen(page.locator('#stand-ins'));
  await another;
  await expect(page.locator('#preview')).not.toContainText('[전화3]');
  await restoreText(page, '[전화4]로 연락하세요');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678로 연락하세요');
});

test('saves a file the AI made with its placeholders back, and says what it cannot restore', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  const input = page.locator('#restore-input');
  const note = page.locator('#answer-note');
  const docx = (body: string) => ({ name: '답변.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(makeDocx(body)) });

  // Nothing is masked yet, so there is nothing to restore with
  await input.setInputFiles(docx(wordParagraph('[전화1]')));
  await expect(note).toHaveText(/^대응표가 비어 있어 되돌리지 못했습니다\./);
  // Nothing came back, so neither the title nor the button says it did
  await expect(page.locator('#h-answer')).toHaveText('AI 답변', { useInnerText: true });
  await expect(page.locator('#copy-restored')).toHaveText(isMobile ? '답변 복사' : '복사');

  await maskText(page, '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#preview')).toHaveText('연락처는 [전화1]입니다.');
  await page.click('#copy-masked');
  const download = page.waitForEvent('download');
  await input.setInputFiles(docx('<w:p><w:r><w:t>회신 번호: [전</w:t></w:r><w:r><w:t>화1], [전화7]</w:t></w:r></w:p>'));
  const file = await download;
  // WebKit on macOS gives the name with its Hangul broken into letters (NFD)
  expect(file.suggestedFilename().normalize('NFC')).toBe('답변 (되돌림).docx');
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect((await textFromFile({ name: file.suggestedFilename(), bytes })).text).toBe('회신 번호: 010-1234-5678, [전화7]');
  await expect(note).toHaveText('답변.docx의 자리표시자 1곳을 되돌려 저장했습니다. 대응표에 없는 자리표시자는 그대로 두었습니다: [전화7]');
  await expect(note).toHaveAttribute('data-warn', 'true');

  await input.setInputFiles({ name: '답변.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
  await expect(note).toHaveText(/^PDF 파일은 되돌리지 못합니다\./);
  await page.locator('#answer').fill('[전화1]');
  await expect(note).toBeHidden();
});

test('makes room for the next text, and tells when its answer has a value of the one before', async ({ page, isMobile }) => {
  await page.goto('/');
  await waitUntilReady(page);
  // Restored without the masked text ever copied: the mapping is kept all the same
  await maskText(page, '연락처는 010-1234-5678입니다.');
  await restoreText(page, '[전화1]로 연락드리겠습니다.');
  const next = page.locator('#next-text');
  await expect(next).toBeHidden();
  await page.click('#copy-restored');
  // Another text in its place is not done with
  await maskText(page, '연락처는 010-1111-2222입니다.');
  await expect(next).toBeHidden();
  await maskText(page, '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#preview')).toHaveText('연락처는 [전화1]입니다.');
  await next.click();
  await expect(page.locator('#source')).toBeFocused();
  for (const box of ['#source', '#answer']) await expect(page.locator(box)).toHaveValue('');
  await expect(next).toBeHidden();

  // The mapping stayed
  await maskText(page, '연락처는 010-9876-5432입니다.');
  await page.click('#copy-masked');
  // Going to the AI on a phone leaves the tab behind
  if (isMobile) await expect(page.locator('#masked-note')).toContainText('탭을 닫으면 답변을 되돌릴 수 없으니');
  await restoreText(page, '[전화2]로 연락드리겠습니다.');
  await expect(page.locator('#restored')).toHaveText('010-9876-5432로 연락드리겠습니다.');
  await expect(page.locator('#restore-note')).toBeHidden();
  await restoreText(page, '[전화1]로 연락드리겠습니다.');
  await expect(page.locator('#restore-note')).toHaveText('앞에서 보낸 글의 개인정보가 들어 있습니다. 이 답변에 맞는지 확인하세요: 010-1234-5678');
  // A text without a value of its own goes on with the one before
  await maskText(page, '더 짧게 써 주세요.');
  await expect(page.locator('#restore-note')).toBeHidden();
});

test('does not give the number of a placeholder typed in one text to a value of the next', async ({ page }) => {
  await page.goto('/');
  await maskText(page, '고객 전화 [전화1]');
  await restoreText(page, '[전화1]로 연락하세요.');
  await page.click('#copy-restored');
  await page.click('#next-text');
  await maskText(page, '고객 전화 010-1234-5678');
  await expect(page.locator('#preview')).toHaveText('고객 전화 [전화2]');
});

test('has the films that the README links to', async ({ request }) => {
  for (const name of ['offline.mp4', 'offline.en.mp4']) {
    const film = await request.get(`/${name}`);
    expect(film.ok()).toBe(true);
    expect((await film.body()).subarray(4, 8).toString()).toBe('ftyp');
  }
});

test('has a card with a picture for the messenger a link is sent in, and never loads it itself', async ({ page, request }) => {
  await page.goto('/');
  const card = (name: string) => page.locator(`meta[property="og:${name}"]`).getAttribute('content');
  expect(await card('title')).toBe('붙여넣기 전에 개인정보 가리기');
  expect(await card('image')).toBe(`${await card('url')}link-preview.png`);
  const picture = await request.get('/link-preview.png');
  expect(picture.ok()).toBe(true);
  const bytes = await picture.body();
  expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`).toBe(`${await card('image:width')}x${await card('image:height')}`);
});

// The android and iphone projects emulate a phone's screen, touch and user agent, not the phone itself.
test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'only the android and iphone projects emulate a phone');

  test('masks and restores by tapping, and fits the screen without sideways scrolling', async ({ page }) => {
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await page.goto('/');
    await waitUntilReady(page);
    expect(await fits()).toBe(true);

    await page.tap('#example');
    await expect(page.locator('#preview')).toContainText('[이름1]');
    await page.tap('#copy-masked');
    await expect(page.locator('#shelf')).toContainText('김철수');
    // The answer that comes with the example would otherwise come in while this one is written
    await page.locator('#answer').scrollIntoViewIfNeeded();
    await expect(page.locator('#restored')).toContainText('김철수 고객님, 안녕하세요.');
    await page.tap('#new-answer');
    await page.keyboard.insertText('[이름1]님께 연락했습니다.');
    await expect(page.locator('#restored')).toHaveText('김철수님께 연락했습니다.');
    expect(await fits()).toBe(true);

    await page.goto('privacy.html');
    expect(await fits()).toBe(true);
  });

  test('shows the whole text for the AI on the first screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto('/');
    await page.click('#example');
    await expect(page.locator('#preview')).toContainText('[전화1]');
    await page.evaluate(() => scrollTo(0, 0));
    const last = page.locator('#preview mark').last();
    await expect(last).toBeInViewport({ ratio: 1 });
    // The steps have no line of their own here, but a screen reader still names them
    await expect(page.locator('.step', { hasText: '가리기' })).toHaveCSS('position', 'absolute');
  });

  test('keeps text boxes at 16px or more, so Safari on iPhone does not zoom in when one is tapped', async ({ page }) => {
    await page.goto('/');
    const small = await page.evaluate(() =>
      // A file input takes no typing, so it never zooms the page
      [...document.querySelectorAll('textarea, input:not([type="checkbox"], [type="file"]), select')]
        .map((e) => [e.id, parseFloat(getComputedStyle(e).fontSize)] as const)
        .filter(([, size]) => size < 16),
    );
    expect(small).toEqual([]);
  });
});

/** Opens the page as if from the installed app, with the model off: the rules find the phone number */
async function openAsInstalledApp(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('hahoe-model', 'off');
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const list = real(query);
      if (query.includes('display-mode: standalone')) Object.defineProperty(list, 'matches', { value: true });
      return list;
    };
  });
  await page.goto('/');
}

/** The installed app on a phone lays the page out as a phone app (src/app-screen.ts) */
const onAppScreen = (page: Page) => page.evaluate(() => document.documentElement.hasAttribute('data-app'));

/** The mapping and its settings: under the steps on the page, on a sheet in the app on a phone */
async function openMapping(page: Page) {
  if (await onAppScreen(page)) await page.click('#open-mapping');
}

async function closeMapping(page: Page) {
  if (await onAppScreen(page)) await page.click('#mapping-sheet .sheet-close');
}

/** The steps to mask or to restore: one page, or one tab each in the app on a phone */
async function showSteps(page: Page, tab: 'mask' | 'restore') {
  if (await onAppScreen(page)) await page.click(`#tab-${tab}`);
}

async function maskAndCopyPhone(page: Page, number = 1) {
  await maskText(page, '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#preview')).toHaveText(`연락처는 [전화${number}]입니다.`);
  await page.click('#copy-masked');
  await expect(page.locator('#shelf')).toContainText('010-1234-5678');
}

const keptMapping = (page: Page) => page.evaluate(() => sessionStorage.getItem('hahoe-mapping'));

test('keeps the mapping when the installed app opens again, only once asked to', async ({ page }) => {
  await openAsInstalledApp(page);
  const keep = page.locator('#keep-mapping');
  await openMapping(page);
  await expect(keep).toBeVisible();
  await expect(keep).not.toBeChecked();
  await closeMapping(page);

  // Off by default: opening again loses the mapping, as in a browser tab
  await maskAndCopyPhone(page);
  expect(await keptMapping(page)).toBeNull();
  await page.reload();
  await expect(page.locator('#shelf li')).toHaveCount(0);

  // On: the mapping is there after the app opens again, and restores the answer
  await openMapping(page);
  await keep.check();
  await closeMapping(page);
  await maskAndCopyPhone(page);
  await page.reload();
  await openMapping(page);
  await expect(keep).toBeChecked();
  await expect(page.locator('#shelf')).toContainText('010-1234-5678');
  await closeMapping(page);
  await showSteps(page, 'restore');
  await restoreText(page, '[전화1]에 연락하세요.');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678에 연락하세요.');

  // Starting over and turning it off both remove the values that were kept
  await openMapping(page);
  await page.click('#reset');
  await page.click('#reset-yes');
  expect(JSON.parse((await keptMapping(page))!)).toMatchObject({ entries: [], numbers: { PHONE: 1 } });
  await closeMapping(page);
  await showSteps(page, 'mask');
  await maskAndCopyPhone(page, 2);
  expect(await keptMapping(page)).toContain('010-1234-5678');
  await openMapping(page);
  await keep.uncheck();
  expect(await keptMapping(page)).toBeNull();
  await page.reload();
  await expect(page.locator('#shelf li')).toHaveCount(0);
});

test('never keeps the mapping in a browser tab', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await expect(page.locator('#keep-mapping')).toBeHidden();
  // Not even when the setting was turned on in the installed app
  await page.evaluate(() => localStorage.setItem('hahoe-keep-mapping', 'on'));
  await page.reload();
  await maskAndCopyPhone(page);
  expect(await keptMapping(page)).toBeNull();
  await page.reload();
  await expect(page.locator('#shelf li')).toHaveCount(0);
});

test('says why an AI answer is not restored once the mapping is gone', async ({ page }) => {
  await openAsInstalledApp(page);
  await maskAndCopyPhone(page);

  // Not kept: the page opens again without the mapping
  await page.reload();
  // Only on a phone are the two boxes on tabs
  if (await page.locator('#tab-restore').isVisible()) await page.click('#tab-restore');
  await restoreText(page, '[전화1]에 연락하세요.');
  await expect(page.locator('#restored')).toHaveText('[전화1]에 연락하세요.');
  await expect(page.locator('#restore-note')).toHaveText(
    '대응표가 비어 있어 되돌리지 못했습니다. 대응표 아래의 "앱을 오가도 대응표 유지"를 켜 두면 AI 앱에 다녀와도 되돌릴 수 있습니다.',
  );
  await expect(page.locator('#restore-note')).toHaveAttribute('data-warn', 'true');
});

// The installed app on a phone (src/app-screen.ts). Its clipboard and share sheet are stood in for, so the
// test sees what the page reads and hands over.
test.describe('the installed app on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'the app screen is for touch screens: only the android and iphone projects emulate one');

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { clipboardText: string[]; shared: ShareData[] };
      w.clipboardText = [];
      w.shared = [];
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          readText: async () => {
            const next = w.clipboardText.shift();
            if (next === undefined) throw new DOMException('Not allowed', 'NotAllowedError');
            return next;
          },
          writeText: async () => {},
        },
      });
      Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => void w.shared.push(data) });
      Object.defineProperty(navigator, 'canShare', { value: () => true });
    });
    await openAsInstalledApp(page);
    // A phone's browser reports a touch screen; an emulated one may not, and then the page keeps its layout
    test.skip(!(await onAppScreen(page)), 'this browser emulates the phone without a coarse pointer');
  });

  const clipboardHas = (page: Page, text: string) =>
    page.evaluate((t) => (window as unknown as { clipboardText: string[] }).clipboardText.push(t), text);

  test('shows the two steps of each tab, with the notes and settings on sheets', async ({ page }) => {
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await expect(page.locator('.intro')).toBeHidden();
    await expect(page.locator('footer')).toBeHidden();
    await expect(page.locator('#tab-mask')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#source')).toBeVisible();
    await expect(page.locator('#answer')).toBeHidden();
    expect(await fits()).toBe(true);

    await page.tap('#tab-restore');
    await expect(page.locator('#tab-restore')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#answer')).toBeVisible();
    await expect(page.locator('#source')).toBeHidden();

    // The mapping, the settings and the notes come up from the bottom, and Escape puts them away
    await page.tap('#open-mapping');
    await expect(page.locator('#mapping-sheet')).toBeVisible();
    await expect(page.locator('#mapping-empty')).toHaveText('가린 값이 여기에 모입니다. 누르면 가리기를 끕니다.');
    await expect(page.locator('#keep-mapping')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#mapping-sheet')).toBeHidden();

    await openSettings(page, '찾기');
    await expect(page.locator('#use-model')).toBeVisible();
    await expect(page.locator('#dictionary')).toBeVisible();
    // What only the page or the Windows program has, such as its button to update, stays out of the app
    await expect(page.locator('.web-only:visible, .program-only:visible')).toHaveCount(0);
    await turnTo(page, '화면');
    await page.selectOption('#look', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('#settings-parts').getByRole('button', { name: '돌아가기' }).tap();
    await expect(page.locator('#settings-parts > nav')).toContainText('어둡게');
    await page.tap('#open-info');
    await expect(page.locator('#hero-title')).toBeVisible();
    // Links leave the app in a new window, so the mapping in memory stays
    await expect(page.locator('#info-sheet a[href="privacy.html"]')).toHaveAttribute('target', '_blank');
    await expect(page.locator('#info-sheet .credits a[href="https://github.com/Timu-code/hahoe"]')).toBeVisible();
    await page.locator('#info-sheet .sheet-close').tap();
    await expect(page.locator('#info-sheet')).toBeHidden();
    await expect(page.locator('#settings-sheet')).toBeVisible();
    await page.locator('#settings-sheet .sheet-close').tap();
    await expect(page.locator('#settings-sheet')).toBeHidden();
    expect(await fits()).toBe(true);
  });

  test('pastes, copies and shares from the buttons at the bottom', async ({ page }) => {
    // Empty: paste first
    await expect(page.locator('#paste-source')).toBeInViewport();
    await expect(page.locator('#copy-masked')).toBeHidden();
    await clipboardHas(page, '연락처는 010-1234-5678입니다.');
    await page.tap('#paste-source');
    await expect(page.locator('#source')).toHaveValue('연락처는 010-1234-5678입니다.');
    await expect(page.locator('#preview')).toHaveText('연락처는 [전화1]입니다.');

    // Then copy or share what came out; sharing fixes the mapping, as copying does
    await expect(page.locator('#paste-source')).toBeHidden();
    await expect(page.locator('#copy-masked')).toBeInViewport();
    await page.tap('#share-masked');
    expect(await page.evaluate(() => (window as unknown as { shared: ShareData[] }).shared)).toEqual([{ text: '연락처는 [전화1]입니다.' }]);
    await expect(page.locator('#mapping-count')).toHaveText('1');
    await expect(page.locator('#open-mapping')).toHaveAttribute('aria-label', '대응표, 1개');

    // On the restoring tab: paste the answer, then copy what was restored
    await page.tap('#tab-restore');
    await expect(page.locator('#paste-answer')).toBeInViewport();
    await clipboardHas(page, '[전화1]에 연락하세요.');
    await page.tap('#paste-answer');
    await expect(page.locator('#restored')).toHaveText('010-1234-5678에 연락하세요.');
    await expect(page.locator('#copy-restored')).toBeInViewport();
    await expect(page.locator('#paste-answer')).toBeHidden();
  });

  test('asks for a paste by hand where the clipboard cannot be read', async ({ page }) => {
    // Nothing queued: reading fails, as where the browser does not allow it
    await page.tap('#paste-source');
    await expect(page.locator('#app-hint')).toHaveText('글 상자를 길게 눌러 붙여넣으세요.');
    await expect(page.locator('#source')).toBeFocused();
  });
});

/** Red pixels on the page shown: the test files have their personal data in red */
const redLeft = (page: Page) =>
  page.locator('#page-view canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let red = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! > 170 && data[i + 1]! < 80 && data[i + 2]! < 80) red++;
    return red;
  });

test('masks a picture: reads it, shows it painted, and saves it with what the user painted too', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.locator('#file-input').setInputFiles('e2e/fixtures/inquiry.png');
  const note = page.locator('#source-note');
  await expect(note).toHaveText(/^inquiry\.png에서 글 \d+자를 꺼냈습니다\. 잘못 읽은 글자가 있을 수 있으니 확인하세요\.$/, { timeout: 30_000 });
  await expect(page.locator('#preview')).toContainText('고객 연락처는 [전화1]입니다.');
  await expect(page.locator('#preview')).toContainText('[이메일1]');

  // Closed without saving: nothing is downloaded, and it can be opened again
  const sheet = page.locator('#pages-sheet');
  await page.click('#save-masked');
  await expect(sheet).toBeVisible();
  await expect(page.locator('#page-turn')).toBeHidden();
  expect(await redLeft(page)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  // A drag paints, and can be taken back
  await page.click('#save-masked');
  const canvas = page.locator('#page-view canvas');
  await expect(canvas).toBeVisible();
  const ink = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext('2d')!.getImageData(20, 20, 200, 50);
      return data.filter((v, i) => i % 4 === 0 && v < 100).length;
    });
  expect(await ink()).toBeGreaterThan(100);
  const at = (await canvas.boundingBox())!;
  const scale = at.width / 560;
  const drag = async () => {
    await page.mouse.move(at.x + 10 * scale, at.y + 10 * scale);
    await page.mouse.down();
    await page.mouse.move(at.x + 150 * scale, at.y + 50 * scale);
    await page.mouse.move(at.x + 260 * scale, at.y + 80 * scale);
    await page.mouse.up();
  };
  await drag();
  await expect.poll(ink).toBe(0);
  await page.click('#page-undo');
  await expect.poll(ink).toBeGreaterThan(100);
  await expect(page.locator('#page-undo')).toBeHidden();

  // So does a box put down, moved and sized with the keyboard. Escape takes the box away, not the sheet.
  const view = page.locator('#page-view');
  const box = page.locator('.page-mark');
  await view.focus();
  await page.keyboard.press('Enter');
  await expect(box).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Enter');
  for (const key of ['ArrowLeft', 'ArrowUp', 'Shift+ArrowRight', 'Shift+ArrowDown']) for (let i = 0; i < 160; i++) await page.keyboard.press(key);
  expect(await ink()).toBeGreaterThan(100);
  await page.keyboard.press('Enter');
  await expect.poll(ink).toBe(0);
  await expect(box).toHaveCount(0);
  await page.click('#page-undo');
  await expect.poll(ink).toBeGreaterThan(100);

  await drag();
  await expect.poll(ink).toBe(0);

  const download = page.waitForEvent('download');
  await page.click('#page-save');
  const file = await download;
  expect(file.suggestedFilename().normalize('NFC')).toBe('inquiry (가림).png');
  await expect(page.locator('#file-note')).toHaveText(/^가린 파일을 저장했습니다\. AI 채팅에/);
  await expect(page.locator('#shelf')).toContainText('010-1234-5678');

  // The saved file, read again: placeholders and no values
  await page.locator('#file-input').setInputFiles(await file.path().then((path) => readFile(path)).then((buffer) => ({ name: '저장.png', mimeType: 'image/png', buffer })));
  await expect(note).toHaveText(/^저장\.png에서/, { timeout: 30_000 });
  const again = await page.locator('#preview').innerText();
  expect(again).toContain('전화1');
  expect(again).not.toMatch(/1234|example|고객 문의/);
});

test('paints on the page that shows, also when the next one is on its way', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.locator('#file-input').setInputFiles('e2e/fixtures/inquiry.pdf');
  await expect(page.locator('#source-note')).toHaveText(/^inquiry\.pdf에서/, { timeout: 30_000 });
  await page.click('#save-masked');
  const canvas = page.locator('#page-view canvas');
  const undo = page.locator('#page-undo');
  await expect(canvas).toBeVisible();
  // Turned and painted before the second page is drawn
  await page.locator('#page-view').evaluate((view) => {
    document.querySelector<HTMLElement>('#page-after')!.click();
    for (let i = 0; i < 2; i++) view.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    // Not to be saved unseen
    document.querySelector<HTMLElement>('#page-view')!.dataset.closed = String(document.querySelector<HTMLButtonElement>('#page-save')!.disabled);
  });
  await expect(page.locator('#page-view')).toHaveAttribute('data-closed', 'true');
  await expect(canvas).toHaveAttribute('aria-label', '가린 모습 2쪽');
  await expect(page.locator('#page-save')).toBeEnabled();
  await expect(undo).toBeHidden();
  await page.click('#page-before');
  await expect(canvas).toHaveAttribute('aria-label', '가린 모습 1쪽');
  await expect(undo).toBeVisible();
  // A box put down then is gone with its page, and is not painted on the next one
  await page.locator('#page-view').evaluate((view) => {
    document.querySelector<HTMLElement>('#page-after')!.click();
    view.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
  });
  await expect(canvas).toHaveAttribute('aria-label', '가린 모습 2쪽');
  await page.locator('#page-view').press('Enter');
  await expect(page.locator('.page-mark')).toBeVisible();
  await page.locator('#page-view').press('Enter');
  await expect(undo).toBeVisible();
  // Taken back on the page that shows as well, and only there
  await page.click('#page-before');
  await expect(canvas).toHaveAttribute('aria-label', '가린 모습 1쪽');
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#page-after')!.click();
    for (let i = 0; i < 2; i++) document.querySelector<HTMLElement>('#page-undo')!.click();
  });
  await expect(canvas).toHaveAttribute('aria-label', '가린 모습 2쪽');
  await expect(undo).toBeVisible();
  // Nor to be saved while the picture still shows what was taken back
  const open = await page.evaluate(() => {
    document.querySelector<HTMLElement>('#page-undo')!.click();
    return !document.querySelector<HTMLButtonElement>('#page-save')!.disabled;
  });
  expect(open).toBe(false);
  await expect(undo).toBeHidden();
  await expect(page.locator('#page-save')).toBeEnabled();
  await page.click('#page-before');
  await expect(canvas).toHaveAttribute('aria-label', '가린 모습 1쪽');
  await expect(undo).toBeHidden();
});

test('says what a picture had in it, also when its progress arrives after the text', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  // Progress comes over a port. WebKit is slow to deliver those; here every browser is.
  await page.addInitScript(() => {
    const add = MessagePort.prototype.addEventListener;
    MessagePort.prototype.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject, ...rest: unknown[]) {
      const late = (e: Event) => setTimeout(() => (typeof listener === 'function' ? listener.call(this, e) : listener.handleEvent(e)), 500);
      return add.call(this, type, late, ...(rest as []));
    };
  });
  await page.goto('/');
  await page.locator('#file-input').setInputFiles('e2e/fixtures/inquiry.png');
  await expect(page.locator('#preview')).toContainText('고객 연락처는 [전화1]입니다.', { timeout: 30_000 });
  await page.waitForTimeout(1000);
  await expect(page.locator('#source-note')).toHaveText(/^inquiry\.png에서 글 \d+자를 꺼냈습니다\. 잘못 읽은 글자가 있을 수 있으니 확인하세요\.$/, { timeout: 1000 });
  await expect(page.locator('#reading')).toBeHidden();
});

test('masks a PDF, with text it only shows, and leaves none of the values in the saved file', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.locator('#file-input').setInputFiles('e2e/fixtures/inquiry.pdf');
  await expect(page.locator('#source-note')).toHaveText(/^inquiry\.pdf에서 글 \d+자를 꺼냈습니다\.$/, { timeout: 30_000 });
  const preview = page.locator('#preview');
  await expect(preview).toContainText('고객 연락처는 [전화1]입니다.');
  // The number in the form field is not in the text of the PDF: it is read from the picture of the page
  await expect(preview).toContainText(/담당자 전화[\s\S]*\[전화\d\]/);
  await expect(preview).toContainText('둘째 쪽 메모: [전화');

  await page.click('#save-masked');
  await expect(page.locator('#page-count')).toHaveText('1 / 2');
  expect(await redLeft(page)).toBe(0);
  await page.click('#page-after');
  await expect(page.locator('#page-count')).toHaveText('2 / 2');
  await expect(page.locator('#page-view canvas')).toHaveAttribute('aria-label', '가린 모습 2쪽');
  expect(await redLeft(page)).toBe(0);

  const download = page.waitForEvent('download');
  await page.click('#page-save');
  const file = await download;
  expect(file.suggestedFilename().normalize('NFC')).toBe('inquiry (가림).pdf');
  const pdf = await getDocument({ data: new Uint8Array(await readFile(await file.path())), verbosity: 0 }).promise;
  expect(pdf.numPages).toBe(2);
  const text = await Promise.all(
    [1, 2].map(async (n) => (await (await pdf.getPage(n)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('')),
  );
  expect(text[0]).toContain('고객 연락처는 [전화1]입니다.');
  expect(text[1]).toMatch(/둘째 쪽 메모: \[전화\d\]/);
  expect(text.join('')).not.toMatch(/1234|345-|9876|example/);
  await pdf.loadingTask.destroy();
});

/** A mapping file with one phone number, and the made-up number it was given */
async function mappingFile() {
  const session = new MaskSession(ko);
  session.standIns = true;
  session.tagFor('010-1234-5678', 'PHONE');
  const buffer = Buffer.from(await lockMapping(session.toMapping(), 'correct horse'));
  return { file: { name: 'mapping.json', mimeType: 'application/json', buffer }, shown: session.entries[0]!.shown! };
}

test('takes made-up values for what the mapping has already', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '번호 010-1234-5678');
  await page.click('#copy-masked');
  const { file, shown } = await mappingFile();
  await page.locator('#import-mapping-file').setInputFiles(file);
  await page.fill('#mapping-password', 'correct horse');
  await page.click('#mapping-lock-yes');
  await expect(page.locator('#mapping-file-note')).toHaveText('가져온 값이 모두 대응표에 있습니다.');
  await restoreText(page, `${shown}로 연락하세요`);
  await expect(page.locator('#restored')).toHaveText('010-1234-5678로 연락하세요');
});

test('takes no mapping in once the page was started over', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  // Opening a file takes until the test lets it
  await page.addInitScript(() => {
    const slow = window as unknown as { letGo?: () => void };
    const decrypt = SubtleCrypto.prototype.decrypt;
    SubtleCrypto.prototype.decrypt = async function (...args) {
      await new Promise<void>((go) => (slow.letGo = go));
      return decrypt.apply(this, args);
    };
  });
  await page.goto('/');
  await maskText(page, '메일 minjun.kim@example.com');
  await page.click('#copy-masked');
  await page.locator('#import-mapping-file').setInputFiles((await mappingFile()).file);
  await page.fill('#mapping-password', 'correct horse');
  await page.click('#mapping-lock-yes');
  await page.waitForFunction(() => 'letGo' in window);
  await page.click('#reset');
  await page.click('#reset-yes');
  await expect(page.locator('#mapping-lock')).toBeHidden();
  await page.evaluate(() => (window as unknown as { letGo(): void }).letGo());
  await page.waitForTimeout(500);
  await expect(page.locator('#shelf li')).toHaveCount(0);
  await expect(page.locator('#mapping-file-note')).toHaveText('');
  // The buttons work again
  await expect(page.locator('#import-mapping')).toBeEnabled();
});

test('brings back what starting over cleared, until something new comes in', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '번호 010-1234-5678');
  await page.click('#copy-masked');
  const startOver = async () => {
    await page.click('#reset');
    await page.click('#reset-yes');
    await expect(page.locator('#shelf .tile')).toHaveCount(0);
    await expect(page.locator('#source')).toHaveValue('');
  };
  await startOver();
  await page.click('#bring-back');
  await expect(page.locator('#preview')).toHaveText('번호 [전화1]');
  await expect(page.locator('#shelf .tile')).toHaveText([/^010-1234-5678/]);
  await expect(page.locator('#export-mapping')).toBeEnabled();
  await expect(page.locator('#bring-back')).toBeHidden();
  // Something new takes its place for good
  await startOver();
  await page.fill('#source', '다른 글');
  await expect(page.locator('#bring-back')).toBeHidden();
  // And so does time
  await page.clock.install();
  await maskText(page, '번호 010-1234-5678');
  await page.click('#copy-masked');
  await startOver();
  await expect(page.locator('#bring-back')).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(page.locator('#bring-back')).toBeHidden();
});

test('opens the drawing of a job under it on a narrow screen, with the job where it was', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto('/');
  const job = page.getByRole('button', { name: '보내기 전에 알려 줍니다' });
  await job.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await job.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  await job.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(300);
  // Where it is as it is pressed: when a try misses, Playwright scrolls before it presses again
  await job.evaluate((el) => addEventListener('click', () => (el.dataset.top = String(el.getBoundingClientRect().top)), { capture: true, once: true }));
  await job.click();
  expect(Math.abs((await job.boundingBox())!.y - Number(await job.getAttribute('data-top')))).toBeLessThan(3);
  await expect(page.locator('#jobs li.open #stage .ask')).toBeVisible();
  // One line, and not a letter to a line
  expect((await page.locator('#open-settings').boundingBox())!.height).toBeLessThan(80);
  await page.setViewportSize({ width: 1200, height: 852 });
  await expect(page.locator('#how > #stage')).toBeVisible();
});

test('saves the mapping to a file locked with a password, and takes it back after starting over', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await maskText(page, '번호 010-1234-5678, 메일 minjun.kim@example.com');
  // Nothing to save until the masked text goes out
  await expect(page.locator('#export-mapping')).toBeDisabled();
  await expect(page.locator('#export-mapping')).toHaveAttribute('title', '가린 글을 복사하면 내보낼 수 있습니다');
  await page.click('#copy-masked');
  await page.click('#export-mapping');
  await page.fill('#mapping-password', 'short');
  await page.fill('#mapping-password-again', 'short');
  await page.click('#mapping-lock-yes');
  await expect(page.locator('#mapping-lock-error')).toHaveText('암호는 8자 이상이어야 합니다.');
  await page.fill('#mapping-password', 'correct horse');
  await page.fill('#mapping-password-again', 'correct horsf');
  await page.click('#mapping-lock-yes');
  await expect(page.locator('#mapping-lock-error')).toHaveText('두 암호가 다릅니다.');
  await page.fill('#mapping-password-again', 'correct horse');
  const downloading = page.waitForEvent('download');
  await page.click('#mapping-lock-yes');
  const download = await downloading;
  expect(download.suggestedFilename().normalize('NFC')).toMatch(/^Hahoe 대응표 \d{4}-\d{2}-\d{2} \d{4}\.json$/);
  const path = testInfo.outputPath('mapping.json');
  await download.saveAs(path);
  const saved = await readFile(path, 'utf8');
  expect(JSON.parse(saved)).toMatchObject({ format: 'hahoe-mapping-locked', version: 1 });
  expect(saved).not.toMatch(/010|minjun/);
  await expect(page.locator('#mapping-lock')).toBeHidden();

  // Another day: the mapping is gone, and comes back from the file
  await page.click('#reset');
  await page.click('#reset-yes');
  await expect(page.locator('#shelf li')).toHaveCount(0);
  const other = testInfo.outputPath('other.json');
  await writeFile(other, '{"format":"hahoe-mapping","version":1,"entries":[]}');
  await page.locator('#import-mapping-file').setInputFiles(other);
  await expect(page.locator('#mapping-file-note')).toHaveText('Hahoe가 내보낸 대응표 파일이 아닙니다.');
  await page.locator('#import-mapping-file').setInputFiles(path);
  await expect(page.locator('#mapping-lock-text')).toContainText('mapping.json');
  await page.fill('#mapping-password', 'correct horsf');
  await page.click('#mapping-lock-yes');
  await expect(page.locator('#mapping-lock-error')).toHaveText('암호가 맞지 않습니다.');
  await page.fill('#mapping-password', 'correct horse');
  await page.click('#mapping-lock-yes');
  await expect(page.locator('#mapping-file-note')).toHaveText('대응표에 값 2개를 가져왔습니다.');
  await expect(page.locator('#shelf')).toContainText('010-1234-5678');
  await restoreText(page, '[전화1]로 연락하고 [이메일1]로 보내 주세요');
  await expect(page.locator('#restored')).toHaveText('010-1234-5678로 연락하고 minjun.kim@example.com으로 보내 주세요');

  // Where [전화1] is another number now, it asks before it clears what is here
  await page.reload();
  await maskText(page, '번호 010-9999-8888');
  await page.click('#copy-masked');
  await page.locator('#import-mapping-file').setInputFiles(path);
  await page.fill('#mapping-password', 'correct horse');
  await page.click('#mapping-lock-yes');
  await expect(page.locator('#mapping-lock-text')).toContainText('서로 다른 곳이 1곳');
  await expect(page.locator('#mapping-lock-fields')).toBeHidden();
  await page.click('#mapping-lock-yes');
  await expect(page.locator('#mapping-file-note')).toHaveText('대응표에 값 2개를 가져왔습니다.');
  await expect(page.locator('#shelf')).not.toContainText('010-9999-8888');
  await expect(page.locator('#shelf')).toContainText('010-1234-5678');
});
