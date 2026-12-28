import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultClientConditions } from 'vite';
import { defineConfig } from 'wxt';
import { MODEL_ID } from '@hahoe/ko/model-id';
import { SITES } from './src/lib/sites';

/** English screens, and finding in English texts, are not offered yet (packages/texts/src/language.ts) */
const ENGLISH = process.env.HAHOE_ENGLISH === '1';

/** What the browser and the Web Store say about the extension (132 characters at most), and the title of its icon, by the language of the browser */
const LOCALES = {
  en: { description: 'Masks personal data in English and Korean text and files you send to AI chats, and puts it back in answers. All in your browser.', open: 'Open Hahoe' },
  ko: { description: 'AI 채팅에 보내는 글과 파일의 한국어 개인정보를 브라우저 안에서 가리고, 답변은 조사까지 맞춰 되돌립니다.', open: 'Hahoe 열기' },
};
/** As Chrome looks them up. The manifest has the Korean ones itself as long as there is no English. */
const localeFiles = () =>
  Object.entries(LOCALES).map(([language, texts]) => ({
    relativeDest: `_locales/${language}/messages.json`,
    contents: JSON.stringify(Object.fromEntries(Object.entries(texts).map(([name, message]) => [name, { message }]))),
  }));

/**
 * The NER model, PDF.js's files and the WASM runtime fetched by `npm run fetch-model`, and the script that picks the
 * theme before the first paint, shared with the web page.
 * Only the model for Korean, the default: models/ may also hold models being tried out (train/export.py). The one for
 * English and the models that read pictures are downloaded when first needed (packages/ui/src/site-files.ts).
 */
const webPublic = fileURLToPath(new URL('../web/public/', import.meta.url));
const SHARED = [`models/${MODEL_ID}`, 'ort', 'pdf', 'onnxruntime-third-party-notices.txt', 'theme.js'];

/**
 * Extension pages load files from the extension itself. The only requests out are for the models that do not ship
 * with it, from the demo site (DEMO_SITE and NEW_SITE in packages/ui/src/site-files.ts), and they carry nothing of
 * the user.
 * 'wasm-unsafe-eval' lets ONNX Runtime compile its WASM, nothing more.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self' https://timu-code.github.io https://hahoe.timu.kr",
  "style-src 'self'",
  "img-src 'self' data:",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function sharedFiles(): { absoluteSrc: string; relativeDest: string }[] {
  const files: { absoluteSrc: string; relativeDest: string }[] = [];
  for (const name of SHARED) {
    const src = join(webPublic, name);
    if (!existsSync(src)) throw new Error(`${src} is missing. Run \`npm run fetch-model\` first.`);
    if (!name.includes('.')) {
      for (const rel of readdirSync(src, { recursive: true, withFileTypes: true })) {
        if (!rel.isFile()) continue;
        const abs = join(rel.parentPath, rel.name);
        files.push({ absoluteSrc: abs, relativeDest: abs.slice(webPublic.length).replaceAll('\\', '/') });
      }
    } else files.push({ absoluteSrc: src, relativeDest: name });
  }
  return files;
}

export default defineConfig({
  srcDir: 'src',
  // WXT looks for public/ next to this file unless told otherwise; the icons and notices live in src/public
  publicDir: 'src/public',
  modules: ['@wxt-dev/module-svelte'],
  // Explicit imports only, so every file says where its names come from
  imports: false,
  manifest: {
    name: 'Hahoe',
    ...(ENGLISH && { default_locale: 'en' }),
    description: ENGLISH ? '__MSG_description__' : LOCALES.ko.description,
    action: { default_title: ENGLISH ? '__MSG_open__' : LOCALES.ko.open },
    // Promise.withResolvers, which PDF.js needs, came in Chrome 119
    // (runtime.getContexts, which finds the offscreen document, in 116, the side panel in 114)
    minimum_chrome_version: '119',
    // offscreen: one document runs the detection model for the whole browser
    // storage: the mapping (session storage, memory only), the settings, and the words always
    // masked (memory only, or on disk if the user chose to keep them on this device)
    // scripting: adds the paste script to AI site tabs that were open before the extension was
    // installed or updated. It reaches only the sites below, which the paste script runs on anyway.
    permissions: ['sidePanel', 'offscreen', 'storage', 'scripting'],
    host_permissions: SITES.flatMap((s) => s.matches),
    content_security_policy: { extension_pages: CSP },
    // Cross-origin isolation for the extension's own pages, so ONNX Runtime may share memory across
    // threads (SharedArrayBuffer). Every file these pages load comes from the extension itself, but for the
    // models that it downloads, which the demo site serves with CORS.
    cross_origin_embedder_policy: { value: 'require-corp' },
    cross_origin_opener_policy: { value: 'same-origin' },
  },
  // The file uploaded to the Chrome Web Store (the default name drops the slash from @hahoe/extension)
  zip: { artifactTemplate: 'hahoe-{{version}}-chrome.zip' },
  hooks: {
    'build:publicAssets': (_wxt, files) => {
      files.push(...sharedFiles(), ...(ENGLISH ? localeFiles() : []));
    },
  },
  vite: () => ({
    define: { __HAHOE_ENGLISH__: ENGLISH },
    // Same model setup as apps/web/vite.config.ts: see the comments there
    worker: { format: 'es' },
    resolve: {
      alias: [{ find: /^onnxruntime-web(\/webgpu)?$/, replacement: 'onnxruntime-web/wasm' }],
      conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions],
    },
    build: { target: 'es2022', chunkSizeWarningLimit: 600 },
  }),
});
