// Draw the app icons and the extension icons from the mark (docs/assets/mark-tile*.svg) with Playwright's
// Chromium, into apps/web/public/icons/ and apps/extension/src/public/icon/. Run it again after
// changing the mark:
//   node scripts/app-icons.mjs
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = new URL('../', import.meta.url);
/** An SVG file's shapes, without the <svg> around them */
const shapes = async (file) =>
  (await readFile(new URL(file, root), 'utf8')).replace(/^\s*<svg[^>]*>|<\/svg>\s*$/g, '');

/** The logo as it is: a rounded tile with see-through corners */
const tile = await shapes('docs/assets/mark-tile.svg');
/** The same tile for 16px, with the edges of the brackets on whole pixels */
const small = await shapes('docs/assets/mark-tile-small.svg');
/**
 * For platforms that cut their own shape (maskable icons, iOS): the colour fills the square, and the mark
 * stays inside the middle 80%, the circle every shape keeps.
 */
const [ground, mark] = tile.split(/(?<=\/>)(?=<path)(.*)/s);
const fullBleed = `${ground.replace(' rx="14"', '')}<g transform="translate(32 32) scale(0.9) translate(-32 -32)">${mark}</g>`;

const web = 'apps/web/public/icons/';
const extension = 'apps/extension/src/public/icon/';
const ICONS = [
  { file: `${web}icon-192.png`, size: 192, art: tile },
  { file: `${web}icon-512.png`, size: 512, art: tile },
  { file: `${web}maskable-512.png`, size: 512, art: fullBleed },
  { file: `${web}apple-touch-icon.png`, size: 180, art: fullBleed },
  { file: `${extension}16.png`, size: 16, art: small },
  { file: `${extension}32.png`, size: 32, art: tile },
  { file: `${extension}48.png`, size: 48, art: tile },
  { file: `${extension}128.png`, size: 128, art: tile },
];

const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();
for (const { file, size, art } of ICONS) {
  const path = fileURLToPath(new URL(file, root));
  await mkdir(fileURLToPath(new URL('./', new URL(file, root))), { recursive: true });
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" style="display:block">${art}</svg></body>`,
  );
  await page.screenshot({ path, omitBackground: true });
  console.log(file);
}
await browser.close();
