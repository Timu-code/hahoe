import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { textFromFile } from '@hahoe/files';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { SITES } from '../../apps/extension/src/lib/sites';
import { makeDocx, wordParagraph } from '../../packages/files/test/make-documents';
import {
  cacheEnglishModel,
  cacheOcrModels,
  clickInPreview,
  drop,
  expect,
  launchWithoutExtension,
  openPanel,
  openSettings,
  previewText,
  received,
  scriptReady,
  seen,
  serveSites,
  test,
  toastText,
} from './fixtures';

/** One pixel in a format Hahoe does not read */
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const text = (file: { name: string; bytes: Uint8Array<ArrayBuffer> }) => textFromFile(file).then((r) => r.text);
const filesGot = (page: import('@playwright/test').Page) => page.evaluate(() => window.files.length);
const drags = (page: import('@playwright/test').Page) => page.evaluate(() => window.drags);

/**
 * Files on disk to pick. Given as paths, Playwright has the browser itself put them into the input, as a
 * user's pick does; given as bytes, the page's own script would, and Hahoe leaves that alone.
 */
async function onDisk(testInfo: import('@playwright/test').TestInfo, files: Record<string, string | Buffer>) {
  const paths: string[] = [];
  for (const [name, content] of Object.entries(files)) {
    paths.push(testInfo.outputPath(name));
    await writeFile(paths.at(-1)!, content);
  }
  return paths;
}

test.beforeEach(async ({ context }) => serveSites(context));

test('masks a Word file dropped on the chat box before the page gets it', async ({ page }, testInfo) => {
  await page.goto(SITES[0]!.home);
  const path = testInfo.outputPath('회의록 010-1234-5678.docx');
  await writeFile(path, makeDocx(wordParagraph('연락처 010-', '1234-5678')));
  await drop(page, '#editor', '', [path]);
  await expect.poll(() => toastText(page)).toContain('파일 1개에서 개인정보 1곳을 가려 올렸습니다');
  const [file, ...more] = await received(page, 1);
  expect(more).toEqual([]);
  // Its name holds the number too
  expect(file!.name).toBe('회의록 [전화1] (가림).docx');
  expect(await text(file!)).toBe('연락처 [전화1]');
  // The drop the page heard was the masked one only
  expect(await seen(page)).toHaveLength(1);
});

test('puts masked files dropped on Claude into its upload input, as it takes no drop made by a script, and still drops them', async ({ page }, testInfo) => {
  await page.goto(SITES[1]!.home);
  const [path] = await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678' });
  await drop(page, '#editor', '', [path!]);
  const [file] = await received(page, 1);
  expect(file!.name).toBe('고객 (가림).txt');
  expect(new TextDecoder().decode(file!.bytes)).toBe('연락처 [전화1]');
  expect(await page.locator('#upload').evaluate((i: HTMLInputElement) => [...i.files!].map((f) => f.name))).toEqual(['고객 (가림).txt']);
  await page.waitForTimeout(300);
  expect(await filesGot(page)).toBe(1);
  // The drop goes back too, as Claude takes down its "drop here" layer only at a drop with files in it
  expect(await drags(page)).toEqual(['drop 1']);
});

test('puts masked files dropped on Gemini into its upload input, as it takes no drop made by a script', async ({ page }, testInfo) => {
  await page.goto(SITES[2]!.home);
  await drop(page, '#editor', '', await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678' }));
  const [file] = await received(page, 1);
  expect(file!.name).toBe('고객 (가림).txt');
  expect(new TextDecoder().decode(file!.bytes)).toBe('연락처 [전화1]');
  expect(await page.locator('#upload').evaluate((i: HTMLInputElement) => [...i.files!].map((f) => f.name))).toEqual(['고객 (가림).txt']);
  await page.waitForTimeout(300);
  expect(await filesGot(page)).toBe(1);
  // Gemini takes down its "drop here" layer at an empty drop, so the files are not dropped as well
  expect(await drags(page)).toEqual(['dragleave 1', 'drop 0']);
});

test('drops masked files dropped into the Claude upload dialog back into it, as it takes a drop made by a script', async ({ page }, testInfo) => {
  await page.goto(SITES[1]!.home);
  await page.evaluate(() => window.openUploadBox());
  await drop(page, '#upload-box', '', await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678' }));
  const [file] = await received(page, 1);
  expect(file!.name).toBe('고객 (가림).txt');
  expect(new TextDecoder().decode(file!.bytes)).toBe('연락처 [전화1]');
  await page.waitForTimeout(300);
  // Not into the upload input as well, which would put them in twice
  expect(await filesGot(page)).toBe(1);
  expect(await page.locator('#upload').evaluate((i: HTMLInputElement) => i.files!.length)).toBe(0);
});

test('masks files picked with the site file picker, and lets those it cannot read through with a warning', async ({ page }, testInfo) => {
  await page.goto(SITES[1]!.home);
  await page.locator('#upload').setInputFiles(await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678', '점.gif': GIF }));
  const [masked, image] = await received(page, 2);
  expect(masked!.name).toBe('고객 (가림).txt');
  expect(new TextDecoder().decode(masked!.bytes)).toBe('연락처 [전화1]');
  expect(image!.name).toBe('점.gif');
  expect(Buffer.from(image!.bytes).equals(GIF)).toBe(true);
  await expect.poll(() => toastText(page)).toContain('가리지 못하는 파일은 그대로 올렸습니다: 점.gif');
  // The input holds the masked copy, so the page never reads the original from it
  expect(await page.locator('#upload').evaluate((i: HTMLInputElement) => [...i.files!].map((f) => f.name))).toEqual(['고객 (가림).txt', '점.gif']);

  // A picker opened from an input the page never put in it
  const chooser = page.waitForEvent('filechooser');
  await page.click('#attach');
  await (await chooser).setFiles(await onDisk(testInfo, { '메모.txt': '새 번호 010-9999-8888' }));
  const [, , memo] = await received(page, 3);
  expect(memo!.name).toBe('메모 (가림).txt');
  expect(new TextDecoder().decode(memo!.bytes)).toBe('새 번호 [전화2]');
  // Hahoe put that input into the page for the pick, and took it out again
  await expect.poll(() => page.locator('[data-hahoe-picker]').count()).toBe(0);
});

test('leaves a file input the page took back as its picker opened where the page put it, and puts the masked files into it', async ({ page }, testInfo) => {
  await page.goto(SITES[1]!.home);
  const chooser = page.waitForEvent('filechooser');
  await page.click('#attach-back');
  await (await chooser).setFiles(await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678' }));
  const [file, ...more] = await received(page, 1);
  expect(more).toEqual([]);
  expect(file!.name).toBe('고객 (가림).txt');
  expect(new TextDecoder().decode(file!.bytes)).toBe('연락처 [전화1]');
  // Where the page put it back, as it was
  const input = page.locator('#picked-back');
  expect(await input.evaluate((i: HTMLInputElement) => [i.parentElement!.tagName, i.hidden, i.hasAttribute('data-hahoe-picker')])).toEqual(['BODY', false, false]);
});

test('uploads none of the files when one it should mask cannot be read', async ({ page }, testInfo) => {
  await page.goto(SITES[2]!.home);
  await page.locator('#upload').setInputFiles(await onDisk(testInfo, { '깨진.docx': 'PK\x03\x04 not a zip', '점.gif': GIF }));
  await expect.poll(() => toastText(page)).toContain('파일을 가리지 못해서 올리지 않았습니다');
  expect(await toastText(page)).toContain('(깨진.docx)');
  expect(await filesGot(page)).toBe(0);
  expect(await page.locator('#upload').evaluate((i: HTMLInputElement) => i.files!.length)).toBe(0);
});

test('takes down the Claude "drop here" layer when masked files dropped on it are not put in', async ({ context, page, extensionId }, testInfo) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: /가린 글 보기/ }).check();
  await page.goto(SITES[1]!.home);
  await drop(page, '#editor', '', await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678' }));
  await expect.poll(() => previewText(page)).toContain('고객 (가림).txt');
  await expect(page.locator('#drop-layer')).toBeVisible();
  await clickInPreview(page, '취소');
  await expect(page.locator('#drop-layer')).toBeHidden();
  expect(await filesGot(page)).toBe(0);
});

test('shows uploaded files masked first when previews are on, and uploads them only on a yes', async ({ context, page, extensionId }, testInfo) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: /가린 글 보기/ }).check();
  await page.goto(SITES[0]!.home);
  const [path, image] = (await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678', '점.gif': GIF })) as [string, string];

  await drop(page, '#editor', '', [path, image]);
  await expect.poll(() => previewText(page)).toContain('가린 파일 미리보기');
  expect(await previewText(page)).toContain('고객 (가림).txt');
  // Nothing has gone up yet
  await expect.poll(() => previewText(page)).toContain('가리지 못하는 파일은 그대로 올라갑니다: 점.gif');
  expect(await previewText(page)).toContain('연락처 [전화1]');
  expect(await previewText(page)).not.toContain('010-1234-5678');
  await clickInPreview(page, '취소');
  await expect.poll(() => previewText(page)).toBe('');
  expect(await filesGot(page)).toBe(0);
  // The page hears the drag end, so it takes down its "drop here" layer
  expect(await drags(page)).toEqual(['dragleave 1', 'drop 0']);

  await drop(page, '#editor', '', [path]);
  await expect.poll(() => previewText(page)).toContain('고객 (가림).txt');
  await clickInPreview(page, '올리기');
  const [file] = await received(page, 1);
  expect(new TextDecoder().decode(file!.bytes)).toBe('연락처 [전화1]');

  // Files picked while others wait take their place, and the page cannot read those from the input either
  const input = page.locator('#upload');
  const picked = await onDisk(testInfo, { 'a.txt': '연락처 010-5555-6666', 'b.txt': '연락처 010-7777-8888' });
  await input.setInputFiles(picked[0]!);
  await expect.poll(() => previewText(page)).toContain('[전화2]');
  await input.setInputFiles(picked[1]!);
  await expect.poll(() => previewText(page)).toContain('[전화3]');
  expect(await input.evaluate((i: HTMLInputElement) => i.files!.length)).toBe(0);
  await clickInPreview(page, '올리기');
  await received(page, 2);
  expect(await page.evaluate(() => window.files.map((f) => f.name))).toEqual(['고객 (가림).txt', 'b (가림).txt']);
});

test('blocks uploads in a tab open before an install or update until it is reloaded', async ({}, testInfo) => {
  const { context, install, close } = await launchWithoutExtension();
  try {
    await serveSites(context);
    const page = await context.newPage();
    await page.goto(SITES[1]!.home);
    const files = await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678' });
    let pickers = 0;
    page.on('filechooser', () => pickers++);
    const uploadsAreBlocked = async () => {
      // The page's own script world gets its part a moment after the paste script
      await page.waitForFunction(() => Symbol.for('hahoe.picker') in HTMLInputElement.prototype);
      await drop(page, '#editor', '', files);
      // No picker opens for the page's own input, nor for one the page never put in it
      pickers = 0;
      await page.click('#upload');
      await page.click('#attach');
      await page.waitForTimeout(500);
      expect(pickers).toBe(0);
      // One the page opens without a click does, and what is picked there goes nowhere
      const chooser = page.waitForEvent('filechooser');
      await page.click('#attach-back');
      await (await chooser).setFiles(files);
      await page.waitForTimeout(500);
      expect(await filesGot(page)).toBe(0);
      // Refused while dragging: the page heard the drag leave, and no drop
      expect(await drags(page)).toEqual(['dragleave 0']);
      expect(await page.locator('[data-hahoe-picker]').count()).toBe(0);
      // After the update two copies of the script are at work here
      expect(await page.locator('hahoe-toast').count()).toBe(1);
    };
    await scriptReady(context, await install(), SITES[1]!);
    await uploadsAreBlocked();
    expect(await toastText(page)).toContain('파일을 가릴 수 없어서 올리지 않았습니다');
    await page.reload();
    await scriptReady(context, await install(), SITES[1]!);
    await uploadsAreBlocked();
    await page.reload();
    await page.locator('#upload').setInputFiles(files);
    const [file] = await received(page, 1);
    expect(new TextDecoder().decode(file!.bytes)).toBe('연락처 [전화1]');
  } finally {
    await close();
  }
});

/** A drop takes whole paths only */
const PICTURE = resolve('e2e/fixtures/inquiry.png');
/** The size of a picture, and how many of its pixels are red like the personal data in the fixture */
const ofPage = (page: import('@playwright/test').Page, bytes: Uint8Array) =>
  page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let red = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i]! > 170 && pixels[i + 1]! < 80 && pixels[i + 2]! < 80) red++;
    return { width: bitmap.width, height: bitmap.height, red };
  }, [...bytes]);

test('paints over the personal data in a picture before the site gets it', async ({ context, page, extensionId }) => {
  await cacheOcrModels(context, extensionId);
  await page.goto(SITES[0]!.home);
  // Its personal data is in red
  const original = await readFile('e2e/fixtures/inquiry.png');
  expect((await ofPage(page, original)).red).toBeGreaterThan(300);
  await drop(page, '#editor', '', [PICTURE]);
  const [file] = await received(page, 1);
  expect(file!.name).toBe('inquiry (가림).png');
  expect(await ofPage(page, file!.bytes)).toEqual({ width: 560, height: 280, red: 0 });
  await expect.poll(() => toastText(page)).toContain('파일 1개에서 개인정보 2곳을 가려 올렸습니다');
  expect(await toastText(page)).toContain('그림과 PDF의 글자는 잘못 읽을 수 있으니');
});

/** A PDF and the text of each of its pages */
async function open(bytes: Uint8Array) {
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const text: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    text.push(items.map((i) => ('str' in i ? i.str : '')).join(''));
  }
  return { doc, text };
}

test('gives the site a PDF with its values painted over and gone from its text', async ({ context, page, extensionId }) => {
  await cacheOcrModels(context, extensionId);
  await page.goto(SITES[1]!.home);
  await page.locator('#upload').setInputFiles(['e2e/fixtures/inquiry.pdf']);
  const [file] = await received(page, 1);
  expect(file!.name).toBe('inquiry (가림).pdf');
  const { doc, text: pages } = await open(file!.bytes);
  await doc.loadingTask.destroy();
  expect(pages[0]).toContain('고객 연락처는 [전화1]입니다.');
  expect(pages[1]).toContain('둘째 쪽 메모: [전화');
  expect(pages.join('')).not.toMatch(/1234|345-|9876|example/);
});

test('shows a masked picture in the preview, and uploads it only on a yes', async ({ context, page, extensionId }) => {
  await cacheOcrModels(context, extensionId);
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: /가린 글 보기/ }).check();
  await page.goto(SITES[0]!.home);
  await drop(page, '#editor', '', [PICTURE]);
  await expect.poll(() => previewText(page), { timeout: 30_000 }).toContain('[전화1]');
  await expect.poll(() => previewText(page)).toContain('가린 파일에 남은 개인정보가 없는지 확인하세요');
  expect(await filesGot(page)).toBe(0);
  await clickInPreview(page, '올리기');
  const [file] = await received(page, 1);
  expect((await ofPage(page, file!.bytes)).red).toBe(0);
});

/** An address in every place of the PDF below that shows on no page */
const UNSEEN = 'hong@example.com';
/**
 * A page that says only "Weekly report". The address is in a comment, a hidden field, the choices of a drop-down, a
 * file pinned to the page, the outline, the form data, a script, the properties, the metadata, and an object left over
 * from an earlier save.
 */
function reportPdf() {
  const stream = (dict: string, body: string) => `<< ${dict} /Length ${body.length} >> stream\n${body}\nendstream`;
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R /Metadata 12 0 R /Outlines 10 0 R /AcroForm << /Fields [7 0 R 8 0 R] /XFA [(datasets) 13 0 R] >> /OpenAction << /S /JavaScript /JS (var to = "${UNSEEN}";) >> >>`,
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> /Annots [6 0 R 7 0 R 8 0 R 9 0 R] >>',
    stream('', 'BT /F 24 Tf 40 120 Td (Weekly report) Tj ET'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /F 2 /Contents (${UNSEEN}) >>`,
    `<< /Type /Annot /Subtype /Widget /FT /Tx /T (note) /V (${UNSEEN}) /Rect [40 10 90 30] /F 2 >>`,
    `<< /Type /Annot /Subtype /Widget /FT /Ch /Ff 131072 /T (to) /V (Choose) /Opt [(Choose) (${UNSEEN})] /Rect [100 10 150 30] /F 2 >>`,
    '<< /Type /Annot /Subtype /FileAttachment /Rect [160 10 180 30] /F 2 /FS << /Type /Filespec /F (list.txt) /EF << /F 14 0 R >> >> >>',
    '<< /Type /Outlines /First 11 0 R /Last 11 0 R /Count 1 >>',
    `<< /Title (${UNSEEN}) /Parent 10 0 R >>`,
    stream('/Type /Metadata /Subtype /XML', `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Keywords>${UNSEEN}</pdf:Keywords></rdf:Description></rdf:RDF></x:xmpmeta>`),
    stream('', `<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data><to>${UNSEEN}</to></xfa:data></xfa:datasets>`),
    stream('/Type /EmbeddedFile', UNSEEN),
    `<< /Author (${UNSEEN}) >>`,
    `<< /Contents (${UNSEEN}) >>`,
  ];
  return Buffer.from(`%PDF-1.7\n${objects.map((o, i) => `${i + 1} 0 obj ${o} endobj\n`).join('')}trailer << /Size 17 /Root 1 0 R /Info 15 0 R >>\n%%EOF\n`);
}

test('uploads a PDF anew with nothing in it to mask too, and leaves behind what shows on no page', async ({ context, page, extensionId }, testInfo) => {
  await cacheOcrModels(context, extensionId);
  // The PDF is in English
  await cacheEnglishModel(context, extensionId);
  await page.goto(SITES[1]!.home);
  const original = reportPdf();
  const hidden = await open(original);
  expect(await (await hidden.doc.getPage(1)).getAnnotations()).toHaveLength(4);
  await hidden.doc.loadingTask.destroy();
  await page.locator('#upload').setInputFiles(await onDisk(testInfo, { 'report.pdf': original }));
  const [file] = await received(page, 1);
  await expect.poll(() => toastText(page)).toContain('가릴 개인정보를 찾지 못했습니다');
  expect(file!.name).toBe('report.pdf');
  expect(Buffer.from(file!.bytes).includes(UNSEEN)).toBe(false);
  const { doc, text } = await open(file!.bytes);
  expect(text).toEqual([expect.stringContaining('Weekly report')]);
  expect(await (await doc.getPage(1)).getAnnotations()).toEqual([]);
  expect([await doc.getOutline(), await doc.getAttachments(), (await doc.getMetadata()).metadata]).toEqual([null, null, null]);
  await doc.loadingTask.destroy();
});

test('masks a name that only the file name has, and leaves the time of a screenshot in it', async ({ context, page, extensionId }, testInfo) => {
  await cacheOcrModels(context, extensionId);
  // The PDF is in English
  await cacheEnglishModel(context, extensionId);
  await page.goto(SITES[1]!.home);
  await page.locator('#upload').setInputFiles(await onDisk(testInfo, { '김민수_상담.txt': '내일 다시 연락드리기로 함', '박서연_보고서.pdf': reportPdf(), '캡처 2026-12-22 110203.txt': '회의록' }));
  const [text, pdf, shot] = await received(page, 3);
  expect(text!.name).toBe('[이름1]_상담 (가림).txt');
  expect(pdf!.name).toBe('[이름2]_보고서 (가림).pdf');
  expect(shot!.name).toBe('캡처 2026-12-22 110203 (가림).txt');
  await expect.poll(() => toastText(page)).toContain('파일 3개에서 개인정보 2곳을 가려 올렸습니다');
});

test('downloads the models that read pictures the first time, and uploads nothing when it cannot', async ({ page }) => {
  // The demo site hangs up in the tests (fixtures.ts), so the download fails
  await page.goto(SITES[0]!.home);
  await drop(page, '#editor', '', [PICTURE]);
  // Every notice on the way: the first one shows only until the download fails
  const notices = new Set<string>();
  await expect
    .poll(async () => {
      notices.add(await toastText(page));
      return [...notices].join('\n');
    }, { intervals: [20], timeout: 30_000 })
    .toContain('읽는 모델을 받지 못했습니다');
  expect([...notices].join('\n')).toContain('읽는 모델을 처음 한\u00a0번 받는 중입니다');
  expect(await toastText(page)).toContain('inquiry.png');
  expect(await filesGot(page)).toBe(0);
});

test('puts masked files into no other chat than the one they were picked in', async ({ context, page, extensionId }, testInfo) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: /가린 글 보기/ }).check();
  await page.bringToFront();
  await page.goto(SITES[1]!.home);
  await page.locator('#upload').setInputFiles(await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678' }));
  await expect.poll(() => previewText(page)).toContain('[전화1]');
  await page.evaluate(() => history.pushState(null, '', '/another-chat'));
  await page.keyboard.press('Enter');
  await expect.poll(() => toastText(page)).toContain('대화가 바뀌어');
  expect(await filesGot(page)).toBe(0);
});
