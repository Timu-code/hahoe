import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { PAGE_IN_ENGLISH } from './src/page.en';

/** About the page, as in its head */
const DESCRIPTION = 'AI 채팅에 보내는 한국어·영어 글과 파일의 개인정보를 브라우저 안에서 가리고, 답변은 조사까지 맞춰 되돌립니다.';
/** This build is for the window of the Windows program (beforeBuildCommand in apps/desktop/src-tauri/tauri.conf.json) */
const PROGRAM = process.env.TAURI_ENV_PLATFORM !== undefined;

/**
 * Add a CSP to the production build only. Every file (page, NER model, WASM) comes from the same site,
 * so connect-src 'self' blocks all external requests. The dev server is skipped because of HMR.
 * GitHub Pages cannot set response headers, so the policy goes in a <meta> tag.
 * The program alone may reach the demo site, for the model for English (DEMO_SITE in packages/ui/src/site-files.ts).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  `connect-src 'self'${PROGRAM ? ' https://timu-code.github.io https://hahoe.timu.kr' : ''}`,
  "style-src 'self'",
  "img-src 'self' data:",
  // blob: for the model worker, which inherits this policy (see src/blob-worker.ts)
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'hahoe-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

/** Where the page is. A link preview takes no relative address for its picture. */
const SITE = 'https://timu-code.github.io/hahoe/';

/** The card that a messenger or a feed shows for a link to the page. Nothing in the page loads the picture. */
function linkPreview(): Plugin {
  const picture = 'link-preview.png';
  const card = {
    'og:type': 'website',
    'og:site_name': 'Hahoe 하회',
    'og:title': '붙여넣기 전에 개인정보 가리기',
    'og:description': DESCRIPTION,
    'og:url': SITE,
    'og:image': SITE + picture,
    'og:image:width': '1280',
    'og:image:height': '640',
    'og:image:alt': '김철수는 여기 두고 [이름1]만 보내세요',
    'og:locale': 'ko_KR',
  };
  return {
    name: 'hahoe-link-preview',
    apply: 'build',
    transformIndexHtml: (_html, { path }) =>
      path !== '/index.html'
        ? []
        : [
            ...Object.entries(card).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
            { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
          ],
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: picture, source: readFileSync(fileURLToPath(new URL(picture, import.meta.url))) });
    },
  };
}

/**
 * The films that the README links to. GitHub offers a film in a repository as a download only, while from here the
 * browser plays it. Nothing in the page loads them.
 */
function films(): Plugin {
  return {
    name: 'hahoe-films',
    apply: 'build',
    generateBundle() {
      for (const fileName of ['offline.mp4', 'offline.en.mp4']) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(fileURLToPath(new URL(`../../docs/assets/${fileName}`, import.meta.url))) });
      }
    },
  };
}

/** The program holds the model for Korean, the default, and downloads those of other languages when they are needed */
function koreanOnly(): Plugin {
  let models: string;
  return {
    name: 'hahoe-korean-only',
    apply: 'build',
    configResolved: ({ root, build }) => void (models = resolve(root, build.outDir, 'models/Timu-code')),
    writeBundle() {
      for (const name of readdirSync(models)) if (!name.startsWith('hahoe-ko-')) rmSync(resolve(models, name), { recursive: true });
    },
  };
}

export default defineConfig({
  // Relative paths, so the page also works under a subpath such as GitHub Pages (/hahoe/)
  base: './',
  plugins: [
    csp(),
    PROGRAM ? koreanOnly() : [linkPreview(), films()],
    VitePWA({
      // src/offline.ts registers the service worker itself, so it can wait for it before loading the model
      injectRegister: false,
      // The page installs as an app (src/install.ts offers it). Paths are relative to the manifest, so the
      // app's start and scope are the page's own folder, also under a subpath such as /hahoe/.
      // No id: it defaults to the start URL, which is unique to this page.
      manifest: {
        name: 'Hahoe 하회',
        short_name: 'Hahoe',
        // A browser that does not know the Korean variant shows the English one to everybody
        description: PAGE_IN_ENGLISH[DESCRIPTION],
        lang: 'en',
        // Not in the plugin's types yet
        ...{ description_localized: { ko: DESCRIPTION } },
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#fcfcfe',
        theme_color: '#fcfcfe',
        // Drawn from the logo by scripts/app-icons.mjs
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // The manifest and its icons are precached with the page; so is the icon Safari takes for the home screen
      includeAssets: ['icons/apple-touch-icon.png'],
      // The service worker is src/sw.ts, written by hand so it can add the isolation headers.
      // A new version waits until every tab is closed: taking over a tab could break it mid-session
      // and reloading would lose the mapping, which lives only in memory.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        // Precache the page, the NER model and the WASM runtime. Revisions come from file contents,
        // so a new model or runtime replaces the old copy after the next deploy.
        globPatterns: ['**/*.{html,js,mjs,css,txt,json,wasm,onnx,woff2,webp}', 'models/**/*.yml', 'pdf/**/*.{bcmap,pfb,ttf}'],
        // The program embeds the notices of its libraries; a visitor of the page has no use for them
        globIgnores: ['program-third-party-notices.txt'],
        // The model (14.7 MB) and the WASM runtime (14.3 MB) exceed Workbox's 2 MiB default
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        // One classic script: offline.ts registers it without type: 'module'
        rollupFormat: 'iife',
      },
    }),
  ],
  // The model worker uses code splitting, which needs ES module output
  worker: { format: 'es' },
  resolve: {
    // Swap the onnxruntime-web build that transformers.js imports (v4 imports onnxruntime-web/webgpu)
    // for the WASM-only build. A model this small does not need WebGPU, and the WebGPU build would add
    // a 26.9 MB asyncify WASM. The browser's default device in transformers.js is wasm either way.
    alias: [{ find: /^onnxruntime-web(\/webgpu)?$/, replacement: 'onnxruntime-web/wasm' }],
    // Pick the build that loads its .wasm and .mjs from wasmPaths (public/ort/, set in src/model.worker.ts)
    // instead of the bundle build, which would emit a second 14 MB copy of the .wasm into assets/.
    conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions],
  },
  build: {
    target: 'es2022',
    // The privacy policy is its own page, so the Chrome Web Store listing can link to it
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        privacy: fileURLToPath(new URL('privacy.html', import.meta.url)),
        privacyInEnglish: fileURLToPath(new URL('privacy.en.html', import.meta.url)),
      },
    },
    // The transformers.js chunk (about 490 KB) only loads in the model worker, so raise the warning limit
    chunkSizeWarningLimit: 600,
  },
});
