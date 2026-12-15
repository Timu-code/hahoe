import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { textFromFile } from '@hahoe/files';
import { hwpxParagraph, makeDocx, makeHwpx, wordParagraph } from '../packages/files/test/make-documents';

const MODEL = '/models/Timu-code/hahoe-ko-pii-ner/onnx/model_quantized.onnx';
const RUNTIME = '/ort/ort-wasm-simd-threaded.wasm';

async function hits(request: APIRequestContext): Promise<Record<string, number>> {
  return (await request.get('/__e2e/hits')).json();
}

async function waitUntilReady(page: Page) {
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
}

/** Load the example and wait until the model has found the names (rules alone do not find them). */
async function maskExample(page: Page) {
  await page.click('#example');
  await expect(page.locator('#masked')).toHaveValue(/\[이름2\]/);
}

test.beforeEach(async ({ request }) => {
  await request.post('/__e2e/up');
  await request.post('/__e2e/reset');
});

test('masks the example, then restores an AI answer with fitting particles', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskExample(page);

  const masked = await page.locator('#masked').inputValue();
  for (const value of ['이서연', '홍길동', '010-1234-5678', 'gildong.hong@example.com', '123456-78-901234', '독막로 999']) {
    expect(masked).not.toContain(value);
  }

  await page.click('#copy-masked');
  await expect(page.locator('#mapping-table tbody')).toContainText('홍길동');

  // The AI picks particles from the placeholders ([이름2]는, [이름1]가); restoring must fix them.
  await page.fill('#answer', '[이름2]는 [전화1]로 안내 문자를 받으시게 됩니다. [이름1]가 담당합니다. [이름9]도 참고');
  await expect(page.locator('#restored')).toHaveValue(
    '홍길동은 010-1234-5678로 안내 문자를 받으시게 됩니다. 이서연이 담당합니다. [이름9]도 참고',
  );
  await expect(page.locator('#restore-note')).toHaveText('3곳을 되돌렸습니다. 대응표에 없는 자리표시자는 그대로 두었습니다: [이름9]');
});

test('keeps the masked text whole until the edited text has been scanned', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await maskExample(page);

  // Shift every offset and redraw in one go, so the new scan (which waits 200 ms) cannot have started.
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
    return {
      copyDisabled: document.querySelector<HTMLButtonElement>('#copy-masked')!.disabled,
      masked: document.querySelector<HTMLTextAreaElement>('#masked')!.value,
    };
  });
  expect(seen.copyDisabled).toBe(true);
  // Old spans laid over the new text left pieces visible, such as '홍길[전화1]4-[이메일1]le.com'
  for (const piece of ['이서', '홍길', '010-', '5678', 'gildong', 'example.com']) expect(seen.masked).not.toContain(piece);

  await expect(page.locator('#copy-masked')).toBeEnabled();
  await expect(page.locator('#masked')).toHaveValue(/^안녕하세요 안녕하세요, 고객지원팀 \[이름1\]입니다/);
});

test('asks before clearing the mapping and keeps it when the question is turned down', async ({ page }) => {
  await page.goto('/');
  // Nothing to copy yet, so copying is off rather than saying it copied nothing
  await expect(page.locator('#copy-masked')).toBeDisabled();
  await expect(page.locator('#copy-restored')).toBeDisabled();
  await page.fill('#source', '010-1234-5678로 연락 주세요');
  await expect(page.locator('#masked')).toHaveValue(/\[전화1\]/);
  await page.click('#copy-masked');
  await expect(page.locator('#mapping-table tbody')).toContainText('010-1234-5678');

  // The question takes focus; Escape turns it down and gives focus back
  await page.click('#reset');
  await expect(page.locator('#reset-confirm')).toBeVisible();
  await expect(page.locator('#reset-no')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#reset-confirm')).toBeHidden();
  await expect(page.locator('#reset')).toBeFocused();
  await expect(page.locator('#mapping-table tbody')).toContainText('010-1234-5678');

  await page.click('#reset');
  await page.click('#reset-yes');
  await expect(page.locator('#mapping-table tbody tr')).toHaveCount(0);
  await expect(page.locator('#mapping-empty')).toBeVisible();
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
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');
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
  await page.getByRole('link', { name: '개인정보처리방침' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('개인정보처리방침');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('link', { name: 'Hahoe 하회' }).click();
  await expect(page.locator('#source')).toBeVisible();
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
  await maskExample(page);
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
    await maskExample(page);
    expect((await hits(request))[MODEL]).toBe(1);
  });

  test('warns under the masked text when the model cannot be loaded', async ({ page, request }) => {
    await request.post('/__e2e/hide-model');
    await page.goto('/');
    await expect(page.locator('#status')).toHaveAttribute('data-state', 'error');
    await page.click('#example');
    await expect(page.locator('#masked')).toHaveValue(/\[전화1\]/);
    await expect(page.locator('#masked-note')).toContainText('이름·주소 등은 대부분 놓칩니다');
  });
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
  await maskExample(page);
});

test('turns the model off and on again, and keeps the choice on this device', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await page.locator('.options summary').click();
  const model = page.getByRole('checkbox', { name: '이름과 주소를 탐지 모델로 찾기' });
  await model.uncheck();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'off');
  await expect(page.locator('#options-meta')).toHaveText('23종류 가림, 탐지 모델 끔');
  // The worker is stopped, so the model's memory is freed
  await expect.poll(() => page.workers().length).toBe(0);
  await page.click('#example');
  await expect(page.locator('#masked')).toHaveValue(/\[전화1\]/);
  await expect(page.locator('#masked')).toHaveValue(/고객지원팀 이서연입니다/);
  await expect(page.locator('#masked-note')).toContainText('탐지 모델을 꺼서');

  await page.reload();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'off');
  await page.locator('.options summary').click();
  await expect(model).not.toBeChecked();

  await model.check();
  await waitUntilReady(page);
  await expect(page.locator('#options-meta')).toHaveText('23종류 가림');
  await maskExample(page);
});

test('never downloads the model or the runtime while the model is off', async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'off');
  // Once the service worker controls the page, it has saved all it saves on install
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.click('#example');
  await expect(page.locator('#masked')).toHaveValue(/\[전화1\]/);
  const fetched = Object.keys(await hits(request));
  expect(fetched.filter((p) => p.startsWith('/models/') || p.startsWith('/ort/'))).toEqual([]);
});

test('describes the app to install, with icons that open offline', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const url = new URL(href!, page.url()).href;
  const manifest = await (await request.get(url)).json();
  expect(manifest).toMatchObject({ name: 'Hahoe 하회', short_name: 'Hahoe', lang: 'ko', start_url: './', scope: './', display: 'standalone' });
  expect(manifest.share_target).toEqual({
    action: './share',
    method: 'POST',
    enctype: 'application/x-www-form-urlencoded',
    params: { title: 'title', text: 'text', url: 'url' },
  });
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
  await expect(page.getByRole('link', { name: 'GitHub에서 소스 코드 보기' })).toBeFocused();
});

/**
 * Share text to the app as Android does: it posts what is shared to the installed app from outside it,
 * as this form on a blank page does. The app's own page allows no forms (form-action 'none').
 * The page must have been opened once, so its service worker takes the post.
 */
async function shareFromAnotherApp(page: Page, fields: { title?: string; text: string }) {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const share = new URL('/share', page.url()).href;
  await page.goto('about:blank');
  await page.evaluate(
    ({ action, fields }) => {
      const form = Object.assign(document.createElement('form'), { method: 'post', action });
      for (const [name, value] of Object.entries({ title: '', url: '', ...fields })) {
        form.append(Object.assign(document.createElement('input'), { name, value }));
      }
      document.body.append(form);
      form.submit();
    },
    { action: share, fields },
  );
}

test('masks text shared from another app, which never reaches the server', async ({ page, request, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium browsers take shares (share_target); Safari and Firefox never post one');
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await request.post('/__e2e/reset');
  await shareFromAnotherApp(page, { title: '문의', text: '연락처는 010-1234-5678입니다.' });
  await expect(page.locator('#source')).toHaveValue('문의\n연락처는 010-1234-5678입니다.');
  await expect(page.locator('#masked')).toHaveValue('문의\n연락처는 [전화1]입니다.');
  // The result and its copy button come first, not the text that was shared
  await expect(page.locator('#copy-masked')).toBeInViewport();
  await expect(page.locator('#masked')).toBeInViewport();
  expect(new URL(page.url()).hash).toBe('');
  expect(Object.keys(await hits(request))).not.toContain('/share');

  // A reload does not wait for a share again
  await page.reload();
  await expect(page.locator('#source')).toHaveValue('');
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
  await maskExample(page);
});

test('says what the closed options hold and goes back to the default kinds', async ({ page }) => {
  await page.goto('/');
  const meta = page.locator('#options-meta');
  const back = page.getByRole('button', { name: '기본값으로 되돌리기' });
  await expect(meta).toHaveText('23종류 가림');

  await page.locator('.options summary').click();
  await expect(back).toBeHidden();
  const name = page.getByRole('group', { name: '다른 정보와 합치면 사람을 특정하는 정보' }).getByRole('checkbox', { name: '이름' });
  await name.uncheck();
  await page.getByRole('textbox', { name: '항상 가릴 말' }).fill('새벽 프로젝트, 한빛상사');
  await expect(meta).toHaveText('22종류와 말 2개 가림');

  await back.click();
  await expect(name).toBeChecked();
  await expect(back).toBeHidden();
  await expect(meta).toHaveText('23종류와 말 2개 가림');
  await expect(page.getByRole('checkbox', { name: '주민번호' })).toBeFocused();
});

test('masks a birth date in part once asked, and restores an answer that names it in English', async ({ page }) => {
  await page.goto('/');
  await waitUntilReady(page);
  await page.fill('#source', '생년월일: 1990년 3월 5일');
  await expect(page.locator('#masked')).toHaveValue('생년월일: [생년월일1]');

  await page.locator('.options summary').click();
  const partial = page.getByRole('group', { name: '일부만 가리기' });
  await partial.getByRole('checkbox', { name: '생년월일은 태어난 해 남기기' }).check();
  await expect(page.locator('#masked')).toHaveValue('생년월일: 1990년 [생년월일1]');
  // Masking in part means nothing for a kind that is not masked
  await page.getByRole('checkbox', { name: '생년월일', exact: true }).uncheck();
  await expect(partial.getByRole('checkbox', { name: '생년월일은 태어난 해 남기기' })).toBeDisabled();
  await page.getByRole('checkbox', { name: '생년월일', exact: true }).check();

  await page.click('#copy-masked');
  await page.fill('#answer', 'Born on 1990년 [BIRTHDATE1], or [생년월일1]');
  await expect(page.locator('#restored')).toHaveValue('Born on 1990년 3월 5일, or 3월 5일');
  await page.getByRole('button', { name: '기본값으로 되돌리기' }).click();
  await expect(partial.getByRole('checkbox', { name: '생년월일은 태어난 해 남기기' })).not.toBeChecked();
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
  await maskExample(page);
  const values = page.locator('#preview mark');
  await page.locator('.options summary').focus();
  await page.keyboard.press(tab);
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

test('lets the masked text box be dragged taller where it sits beside the steps', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const masked = page.locator('#masked');
  const before = (await masked.boundingBox())!.height;
  // The resize handle sets the box's height; filling the column must not override it
  await masked.evaluate((el, h) => (el.style.height = `${h}px`), before + 120);
  expect(Math.round((await masked.boundingBox())!.height)).toBe(Math.round(before + 120));
});

test('keeps no copy of the text once the page reloads', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  await page.locator('#source').fill('연락처는 010-1234-5678입니다.');
  await expect(page.locator('#masked')).toHaveValue('연락처는 [전화1]입니다.');
  await page.locator('#answer').fill('[전화1]로 연락드리겠습니다.');
  await expect(page.locator('#restored')).toHaveValue('010-1234-5678로 연락드리겠습니다.');
  // Without autocomplete="off", Firefox puts the text back after a reload
  await page.reload();
  for (const box of ['#source', '#masked', '#answer', '#restored']) await expect(page.locator(box)).toHaveValue('');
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
  await expect(page.locator('#masked')).toHaveValue('담당자 연락처는 [전화1]입니다.');
  await expect(note).toHaveText(`회의록.docx에서 글 ${word.length}자를 꺼냈습니다.`);
  await expect(note).toHaveAttribute('data-warn', 'false');

  const hangul = makeHwpx({ section0: hwpxParagraph('회신은 010-2222-3333으로') });
  await page.locator('#file-input').setInputFiles({ name: '공문.hwpx', mimeType: 'application/octet-stream', buffer: Buffer.from(hangul) });
  await expect(page.locator('#masked')).toHaveValue('회신은 [전화1]으로');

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
    document.querySelector('#source')!.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#masked')).toHaveValue('메모 [전화1]');
  await source.press('End');
  await source.pressSequentially('!');
  await expect(note).toBeHidden();
});

test('saves the opened file masked, and puts its placeholders in the mapping', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  const save = page.locator('#save-masked');
  const note = page.locator('#file-note');
  await page.click('#example');
  await expect(save).toBeHidden();

  const docx = makeDocx(wordParagraph('담당자 연락처는 010-1234-5678입니다.'), { extra: { 'word/media/image1.png': new Uint8Array([1]) } });
  const name = '회의록 010-1234-5678.docx';
  await page.locator('#file-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(docx) });
  await expect(page.locator('#masked')).toHaveValue('담당자 연락처는 [전화1]입니다.');
  const download = page.waitForEvent('download');
  await save.click();
  const file = await download;
  // WebKit on macOS gives the name with its Hangul broken into letters (NFD)
  expect(file.suggestedFilename().normalize('NFC')).toBe('회의록 [전화1] (가림).docx');
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect((await textFromFile({ name: file.suggestedFilename(), bytes })).text).toBe('담당자 연락처는 [전화1]입니다.');
  await expect(note).toHaveText(/^가린 파일을 저장했습니다\. 그림 1개는 그대로 들어 있어/);
  await expect(note).toHaveAttribute('data-warn', 'true');
  await expect(page.locator('#mapping-table tbody')).toContainText('010-1234-5678');

  // Edited, the text is no longer the file's
  await page.locator('#source').press('End');
  await page.locator('#source').pressSequentially('!');
  await expect(save).toBeHidden();
  await expect(note).toBeHidden();
});

test('saves a file the AI made with its placeholders back, and says what it cannot restore', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hahoe-model', 'off'));
  await page.goto('/');
  const input = page.locator('#restore-input');
  const note = page.locator('#answer-note');
  const docx = (body: string) => ({ name: '답변.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(makeDocx(body)) });

  // Nothing is masked yet, so there is nothing to restore with
  await input.setInputFiles(docx(wordParagraph('[전화1]')));
  await expect(note).toHaveText(/^대응표가 비어 있어 되돌리지 못했습니다\./);

  await page.locator('#source').fill('연락처는 010-1234-5678입니다.');
  await expect(page.locator('#masked')).toHaveValue('연락처는 [전화1]입니다.');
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

// The android and iphone projects emulate a phone's screen, touch and user agent, not the phone itself.
test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'only the android and iphone projects emulate a phone');

  test('masks and restores by tapping, and fits the screen without sideways scrolling', async ({ page }) => {
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await page.goto('/');
    await waitUntilReady(page);
    expect(await fits()).toBe(true);

    await page.tap('#example');
    await expect(page.locator('#masked')).toHaveValue(/\[이름2\]/);
    await page.tap('#copy-masked');
    await expect(page.locator('#mapping-table tbody')).toContainText('홍길동');
    await page.tap('#answer');
    await page.keyboard.insertText('[이름2]님께 연락했습니다.');
    await expect(page.locator('#restored')).toHaveValue('홍길동님께 연락했습니다.');
    expect(await fits()).toBe(true);

    await page.goto('privacy.html');
    expect(await fits()).toBe(true);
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

async function maskAndCopyPhone(page: Page) {
  await page.fill('#source', '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#masked')).toHaveValue('연락처는 [전화1]입니다.');
  await page.click('#copy-masked');
  await expect(page.locator('#mapping-table tbody')).toContainText('010-1234-5678');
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
  await expect(page.locator('#mapping-table tbody tr')).toHaveCount(0);

  // On: the mapping is there after the app opens again, and restores the answer
  await openMapping(page);
  await keep.check();
  await closeMapping(page);
  await maskAndCopyPhone(page);
  await page.reload();
  await openMapping(page);
  await expect(keep).toBeChecked();
  await expect(page.locator('#mapping-table tbody')).toContainText('010-1234-5678');
  await closeMapping(page);
  await showSteps(page, 'restore');
  await page.fill('#answer', '[전화1]에 연락하세요.');
  await expect(page.locator('#restored')).toHaveValue('010-1234-5678에 연락하세요.');

  // Starting over and turning it off both remove what was kept
  await openMapping(page);
  await page.click('#reset');
  await page.click('#reset-yes');
  expect(await keptMapping(page)).toBeNull();
  await closeMapping(page);
  await showSteps(page, 'mask');
  await maskAndCopyPhone(page);
  expect(await keptMapping(page)).toContain('010-1234-5678');
  await openMapping(page);
  await keep.uncheck();
  expect(await keptMapping(page)).toBeNull();
  await page.reload();
  await expect(page.locator('#mapping-table tbody tr')).toHaveCount(0);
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
  await expect(page.locator('#mapping-table tbody tr')).toHaveCount(0);
});

test('restores an AI answer shared from another app, with the mapping kept across the share', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium browsers take shares (share_target)');
  await openAsInstalledApp(page);
  await openMapping(page);
  await page.locator('#keep-mapping').check();
  await closeMapping(page);
  await maskAndCopyPhone(page);

  await shareFromAnotherApp(page, { text: '[전화1]에 연락하세요.' });
  await expect(page.locator('#answer')).toHaveValue('[전화1]에 연락하세요.');
  await expect(page.locator('#restored')).toHaveValue('010-1234-5678에 연락하세요.');
  await expect(page.locator('#source')).toHaveValue('');
  await expect(page.locator('#copy-restored')).toBeInViewport();
  await expect(page.locator('#restored')).toBeInViewport();
});

test('says why a shared AI answer is not restored once the mapping is gone', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium browsers take shares (share_target)');
  await openAsInstalledApp(page);
  await maskAndCopyPhone(page);

  // Not kept: the share opens the page again, without the mapping
  await shareFromAnotherApp(page, { text: '[전화1]에 연락하세요.' });
  await expect(page.locator('#answer')).toHaveValue('[전화1]에 연락하세요.');
  await expect(page.locator('#restored')).toHaveValue('[전화1]에 연락하세요.');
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
    await expect(page.locator('.hero')).toBeHidden();
    await expect(page.locator('footer')).toBeHidden();
    await expect(page.locator('#tab-mask')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#source')).toBeVisible();
    await expect(page.locator('#answer')).toBeHidden();
    await expect(page.locator('#masked-note')).toHaveText('이\u00a0글을 AI 앱에 붙여넣으세요. 복사하거나 공유하면 대응표에 들어갑니다.');
    expect(await fits()).toBe(true);

    await page.tap('#tab-restore');
    await expect(page.locator('#tab-restore')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#answer')).toBeVisible();
    await expect(page.locator('#source')).toBeHidden();

    // The mapping, the settings and the notes come up from the bottom, and Escape puts them away
    await page.tap('#open-mapping');
    await expect(page.locator('#mapping-sheet')).toBeVisible();
    await expect(page.locator('#mapping-empty')).toHaveText('아직 없습니다. 가린 글을 복사하거나 공유하면 여기에 쌓입니다. 앱을 닫으면 사라집니다.');
    await expect(page.locator('#keep-mapping')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#mapping-sheet')).toBeHidden();

    await page.tap('#open-settings');
    await expect(page.locator('#use-model')).toBeVisible();
    await expect(page.locator('#dictionary')).toBeVisible();
    await page.tap('#theme');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.tap('#open-info');
    await expect(page.locator('#hero-title')).toBeVisible();
    // Links leave the app in a new window, so the mapping in memory stays
    await expect(page.locator('#info-sheet a[href="privacy.html"]')).toHaveAttribute('target', '_blank');
    await expect(page.locator('#info-sheet a[href="https://github.com/Timu-code/hahoe"]')).toBeVisible();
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
    await expect(page.locator('#masked')).toHaveValue('연락처는 [전화1]입니다.');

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
    await expect(page.locator('#restored')).toHaveValue('010-1234-5678에 연락하세요.');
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
