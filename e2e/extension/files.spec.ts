import { writeFile } from 'node:fs/promises';
import { textFromFile } from '@hahoe/files';
import { SITES } from '../../apps/extension/src/lib/sites';
import { makeDocx, wordParagraph } from '../../packages/files/test/make-documents';
import { clickInPreview, drop, expect, openPanel, openSettings, previewText, received, seen, serveSites, test, toastText } from './fixtures';

/** One white pixel */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4//8/AAX+Av4zEpUUAAAAAElFTkSuQmCC', 'base64');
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
  await page.locator('#upload').setInputFiles(await onDisk(testInfo, { '고객.txt': '연락처 010-1234-5678', '점.png': PNG }));
  const [masked, image] = await received(page, 2);
  expect(masked!.name).toBe('고객 (가림).txt');
  expect(new TextDecoder().decode(masked!.bytes)).toBe('연락처 [전화1]');
  expect(image!.name).toBe('점.png');
  expect(Buffer.from(image!.bytes).equals(PNG)).toBe(true);
  await expect.poll(() => toastText(page)).toContain('가리지 못하는 파일은 그대로 올렸습니다: 점.png');
  // The input holds the masked copy, so the page never reads the original from it
  expect(await page.locator('#upload').evaluate((i: HTMLInputElement) => [...i.files!].map((f) => f.name))).toEqual(['고객 (가림).txt', '점.png']);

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
  await page.locator('#upload').setInputFiles(await onDisk(testInfo, { '깨진.docx': 'PK\x03\x04 not a zip', '점.png': PNG }));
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
