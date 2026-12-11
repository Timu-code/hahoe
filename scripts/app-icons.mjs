// Draw the demo page's app icons from its logo (the <svg class="logo"> in apps/web/index.html) with
// Playwright's Chromium, into apps/web/public/icons/. Run it again after changing the logo:
//   node scripts/app-icons.mjs
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const INDIGO = '#1d2754';
const OCHRE = '#d9a13b';
const FACE = `
  <path d="M32 6C43 6 50 13 50 24c0 7-2 12-4 16-3 4-8 5-14 5s-11-1-14-5c-2-4-4-9-4-16C14 13 21 6 32 6z" fill="${OCHRE}" />
  <path d="M18 18.5q5-5 11-1M35 17.5q6-4 11 1" fill="none" stroke="${INDIGO}" stroke-width="3.4" stroke-linecap="round" />
  <path d="M20 26q4-4 8 0M36 26q4-4 8 0" fill="none" stroke="${INDIGO}" stroke-width="2.6" stroke-linecap="round" />
  <path d="M21.5 32.5h21q-2.5 8-10.5 8t-10.5-8z" fill="${INDIGO}" />
  <path d="M19.5 47.5q12.5 4 25 0-2.5 9-12.5 9t-12.5-9z" fill="${OCHRE}" />`;

/** The logo as it is: a rounded tile with see-through corners */
const tile = `<rect width="64" height="64" rx="14" fill="${INDIGO}" />${FACE}`;
/**
 * For platforms that cut their own shape (maskable icons, iOS): the colour fills the square, and the face
 * shrinks into the middle 80%, the circle every shape keeps.
 */
const fullBleed = `<rect width="64" height="64" fill="${INDIGO}" /><g transform="translate(32 32) scale(0.8) translate(-32 -32)">${FACE}</g>`;

const ICONS = [
  { file: 'icon-192.png', size: 192, art: tile },
  { file: 'icon-512.png', size: 512, art: tile },
  { file: 'maskable-512.png', size: 512, art: fullBleed },
  { file: 'apple-touch-icon.png', size: 180, art: fullBleed },
];

const dir = fileURLToPath(new URL('../apps/web/public/icons/', import.meta.url));
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage();
for (const { file, size, art } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" style="display:block">${art}</svg></body>`,
  );
  await page.screenshot({ path: `${dir}${file}`, omitBackground: true });
  console.log(`apps/web/public/icons/${file}`);
}
await browser.close();
