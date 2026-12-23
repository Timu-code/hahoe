import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { textFromFile } from '@hahoe/files';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { SITES } from '../../apps/extension/src/lib/sites';
import { makeDocx, wordParagraph } from '../../packages/files/test/make-documents';
import { cacheOcrModels, clickInPreview, drop, expect, openPanel, openSettings, previewText, received, seen, serveSites, test, toastText } from './fixtures';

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
  await openSettings(panel);
  await panel.getByRole('checkbox', { name: /가린 글 보기/ }).check();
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
  await openSettings(panel);
  await panel.getByRole('checkbox', { name: /가린 글 보기/ }).check();
  await page.goto(SITES[0]!.home);
  const path = testInfo.outputPath('고객.txt');
  await writeFile(path, '연락처 010-1234-5678');

  await drop(page, '#editor', '', [path]);
  await expect.poll(() => previewText(page)).toContain('가린 파일 미리보기');
  expect(await previewText(page)).toContain('고객 (가림).txt');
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
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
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
  await openSettings(panel);
  await panel.getByRole('checkbox', { name: /가린 글 보기/ }).check();
  await page.goto(SITES[0]!.home);
  await drop(page, '#editor', '', [PICTURE]);
  await expect.poll(() => previewText(page), { timeout: 30_000 }).toContain('[전화1]');
  expect(await filesGot(page)).toBe(0);
  await clickInPreview(page, '올리기');
  const [file] = await received(page, 1);
  expect((await ofPage(page, file!.bytes)).red).toBe(0);
});

/**
 * A page that says only "Weekly report", with a comment on it and whose name the file carries. The name in the
 * XMP metadata, the title in the outline, a property of the user's own and a hidden form field are apart from those.
 */
function pdfWith(comment: string, author: string, { creator = 'Team', bookmark = 'Weekly report', manager = 'Team', field = 'Yes' } = {}) {
  const utf16 = (text: string) => `<FEFF${[...text].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}>`;
  // Dates, ids and programs as most files have them: nothing to mask in those
  const usual =
    '<xmp:CreateDate>2026-12-23T10:15:30+09:00</xmp:CreateDate><xmp:CreatorTool>Adobe InDesign 18.0 (Macintosh)</xmp:CreatorTool><pdf:Producer>Microsoft® Word 2021</pdf:Producer>' +
    '<xmpMM:DocumentID>uuid:4F0A2C1B-7D3E-4B5A-9C68-0123456789AB</xmpMM:DocumentID><xmpMM:InstanceID>uuid:91273645-0102-3456-7890-A1B2C3D4E5F6</xmpMM:InstanceID><dc:format>application/pdf</dc:format><photoshop:ICCProfile>sRGB IEC61966-2.1</photoshop:ICCProfile>';
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/">${usual}<dc:creator><rdf:Seq><rdf:li>${creator}</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta>`;
  const draw = 'BT /F 24 Tf 40 120 Td (Weekly report) Tj ET';
  return Buffer.from(`%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R /Metadata 8 0 R /Outlines 9 0 R /AcroForm << /Fields [12 0 R] >> >> endobj
2 0 obj << /Type /Pages /Count 1 /Kids [3 0 R] >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> /Annots [6 0 R 12 0 R] >> endobj
4 0 obj << /Length ${draw.length} >> stream
${draw}
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
6 0 obj << /Type /Annot /Subtype /Text /Rect [10 10 30 30] /F 2 /Contents ${utf16(comment)} >> endobj
7 0 obj << /Author ${utf16(author)} /Manager ${utf16(manager)} /SourceModified (D:20261223101530) /ContentTypeId (0x010100A1B2C3D4E5F60718293A4B5C6D7E8F90) /GrammarlyDocumentId (f3a9c0d1e2b34c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5) >> endobj
8 0 obj << /Type /Metadata /Subtype /XML /Length ${Buffer.byteLength(xmp)} >> stream
${xmp}
endstream endobj
9 0 obj << /Type /Outlines /First 10 0 R /Last 10 0 R /Count 1 >> endobj
10 0 obj << /Title (Weekly report) /Parent 9 0 R /First 11 0 R /Last 11 0 R /Count 1 >> endobj
11 0 obj << /Title ${utf16(bookmark)} /Parent 10 0 R >> endobj
12 0 obj << /Type /Annot /Subtype /Widget /FT /Tx /T (note) /V ${utf16(field)} /Rect [40 10 90 30] /F 2 >> endobj
trailer << /Size 13 /Root 1 0 R /Info 7 0 R >>
%%EOF
`);
}

test('leaves out what a PDF holds but shows on no page, and lets one with nothing to mask through as it is', async ({ context, page, extensionId }, testInfo) => {
  await cacheOcrModels(context, extensionId);
  await page.goto(SITES[1]!.home);
  const plain = pdfWith('Looks good', 'Team');
  const [first, second] = await onDisk(testInfo, { 'note.pdf': pdfWith('담당자 010-1234-5678', 'Team'), 'plain.pdf': plain });
  await page.locator('#upload').setInputFiles([first!]);
  const [noted] = await received(page, 1);
  expect(noted!.name).toBe('note (가림).pdf');
  const { doc, text } = await open(noted!.bytes);
  expect(text[0]).toContain('Weekly report');
  expect(await (await doc.getPage(1)).getAnnotations()).toEqual([]);
  await doc.loadingTask.destroy();
  await page.locator('#upload').setInputFiles([second!]);
  const [, same] = await received(page, 2);
  expect(same!.name).toBe('plain.pdf');
  expect(Buffer.from(same!.bytes).equals(plain)).toBe(true);
});

test('masks a PDF whose only personal data is in its metadata, its outline or a hidden form field', async ({ context, page, extensionId }, testInfo) => {
  await cacheOcrModels(context, extensionId);
  await page.goto(SITES[1]!.home);
  const paths = await onDisk(testInfo, {
    'metadata.pdf': pdfWith('Looks good', 'Team', { creator: 'hong@example.com' }),
    'outline.pdf': pdfWith('Looks good', 'Team', { bookmark: '담당자 010-1234-5678' }),
    'property.pdf': pdfWith('Looks good', 'Team', { manager: 'hong@example.com' }),
    'field.pdf': pdfWith('Looks good', 'Team', { field: 'hong@example.com' }),
  });
  await page.locator('#upload').setInputFiles(paths);
  const files = await received(page, 4);
  expect(files.map((f) => f!.name)).toEqual(['metadata (가림).pdf', 'outline (가림).pdf', 'property (가림).pdf', 'field (가림).pdf']);
  for (const file of files) {
    const { doc, text } = await open(file!.bytes);
    expect(text[0]).toContain('Weekly report');
    expect(await doc.getOutline()).toBeNull();
    expect((await doc.getMetadata()).metadata).toBeNull();
    await doc.loadingTask.destroy();
  }
});

test('masks a name that only the file name has, and leaves the time of a screenshot in it', async ({ context, page, extensionId }, testInfo) => {
  await cacheOcrModels(context, extensionId);
  await page.goto(SITES[1]!.home);
  const plain = pdfWith('Looks good', 'Team');
  await page.locator('#upload').setInputFiles(await onDisk(testInfo, { '김민수_상담.txt': '내일 다시 연락드리기로 함', '박서연_보고서.pdf': plain, '캡처 2026-12-22 110203.txt': '회의록' }));
  const [text, pdf, shot] = await received(page, 3);
  expect(text!.name).toBe('[이름1]_상담 (가림).txt');
  // Nothing in it had to go
  expect(pdf!.name).toBe('[이름2]_보고서 (가림).pdf');
  expect(Buffer.from(pdf!.bytes).equals(plain)).toBe(true);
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
