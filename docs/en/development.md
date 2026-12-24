# Development

[한국어](../development.md) · English

## Running it

Node.js 22.12 or later is needed.

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model       # download the models, the WASM runtime and the PDF.js files (once)
npm run dev               # demo: http://localhost:5173
npm run build:extension   # extension: apps/extension/.output/chrome-mv3
```

Load the built extension with "Load unpacked" in the developer mode of `chrome://extensions`.

- `npm run fetch-model` downloads the models from fixed revisions on Hugging Face and checks their SHA-256.\
  If a download fails, the same file is taken from this repository's [releases](https://github.com/Timu-code/hahoe/releases?q=model).\
  The tags of these releases start with `model-`.
- On Linux (x64), you can skip the CUDA files of onnxruntime-node (236 MB) with `ONNXRUNTIME_NODE_INSTALL=skip npm install`.

## Commands

```
npm test            # unit tests (with the real model too, if it is there)
npm run typecheck   # type check
npm run eval        # evaluation (see evaluation.md)
npm run build       # build the page: apps/web/dist. Only the build has the CSP
npm run build:extension   # build the Chrome extension: apps/extension/.output/chrome-mv3
npm run zip:extension     # zip for the web store: apps/extension/.output/hahoe-<version>-chrome.zip
npm run preview     # open the built page
npm run e2e         # test the built page and extension in browsers (after build and build:extension)
```

<details>
<summary><b>Browsers used by the E2E tests</b>: three browsers, two phone screens and the extension</summary>

| Project | Browser | CI |
|---|---|---|
| chrome | Google Chrome as installed | Linux |
| firefox | Playwright's Firefox | Linux |
| webkit | Playwright's WebKit | macOS |
| android | Chromium emulating a Pixel 9 | Linux |
| iphone | WebKit emulating an iPhone 15 | macOS |
| extension | Chromium with the extension loaded | Linux |

The extension is tested with the real clipboard on `e2e/extension/ai-site.html`, served at the addresses of the three AI sites.\
The tests cannot reach the demo site, and those that read pictures put the models in the extension's cache first.\
Playwright's browsers are downloaded once.

```
npx playwright install firefox webkit
npx playwright install --no-shell chromium
```

</details>

## Folders

```
packages/core/   the engine: overlaps, rule and dictionary detectors, masking and restoring (knows no language)
packages/ko/     the Korean pack: rules.json, validators, particle correction, connecting the detection model
packages/files/  files: reads DOCX, HWPX, text, PDF and pictures, writes masked copies, restores files the AI made
packages/texts/  the texts on the screens of the demo, the extension and the Windows program, and the screen language
packages/theme/  the colors, font, list style and motion that the demo, the extension and the Windows program share
apps/web/        the demo page (Vite): screens, model workers, service worker, privacy policy
apps/extension/  the Chrome extension (WXT, Svelte): side panel, offscreen models, pasting on AI sites
apps/desktop/    the Windows program (Tauri 2, Rust): shortcuts, clipboard, tray, notices. Its window is the page of apps/web
train/           fine-tuning the detection model: data, training, ONNX export (docs/en/training.md)
e2e/             Playwright tests
eval/            evaluation sets, scoring, results
scripts/         fetch-model.mjs: downloads the models, WASM runtime and PDF.js files; app-icons.mjs: draws the icons
docs/            documents, with the logo and README pictures in assets/
```

[How it works](how-it-works.md) explains how finding, masking and restoring fit together, and the format of the mapping.

## Web page

The demo page and the app installed on a phone or a computer are the same page in `apps/web/`.

<details>
<summary><b>Runtime</b>: model workers, cross-origin isolation, CSP</summary>

- **Model workers:** they start from blob URLs and so inherit the page's CSP.\
  The CSP is in a `<meta>` tag, not a header.
- **Cross-origin isolation:** the service worker (`src/sw.ts`) adds the COOP and COEP headers GitHub Pages cannot send.\
  ONNX Runtime needs them to use several threads.\
  The first visit, before the service worker takes over, runs on one.

</details>

<details>
<summary><b>Storage and updates</b>: the mapping, the cache, and when a new version comes in</summary>

- **Mapping:** it is in the tab's memory, and in sessionStorage too if "keep the mapping" is on in the installed app (`src/keep.ts`).\
  So the service worker never changes a tab in use.\
  A new version comes in once all tabs are closed and opened again.
- **Cache:** the page is saved on install, and the detection model and WASM runtime when they are first loaded.\
  So people who turned the model off (a switch in `localStorage`) do not download a new one.

</details>

<details>
<summary><b>Installed app</b>: app details, receiving shares, the phone layout</summary>

- **App details:** the manifest is in `vite.config.ts`, and `scripts/app-icons.mjs` makes the icons.
- **Receiving shares:** text from the Android share menu comes by POST, so it is not left in an address or the history, and only the service worker answers.\
  The text is not stored but handed to a page opened with `#shared` (`src/share.ts`).\
  Text with placeholders is taken for an AI answer and restored, and other text is masked.
- **Phone layout:** `public/theme.js` sets `data-app` before the first paint if the page is an installed app on a touch screen.\
  Then `src/app-screen.ts` splits the steps into two tabs and moves the mapping, settings and information into `<dialog>`s.

</details>

<details>
<summary><b>Files</b>: taking out the text, saving a masked copy, restoring files the AI made</summary>

It is all in `packages/files/src/`.

- **Opening:** `documents.ts` unpacks the zip of a DOCX or HWPX with `DecompressionStream` and collects the text from the XML.\
  It notes where in the XML each character came from.\
  For HWP and old DOC files it only explains how to open them.
- **Saving a masked copy:** `masked-file.ts` puts placeholders only in the places noted, and masks values in field codes, links and charts too.\
  Mail and phone links whose address is not in the text are emptied, and a chart counts as an object left as it is.\
  Properties, comments, tracked changes, the preview of the first page, alt text and XML comments are emptied or removed.\
  A picture with a name of its own, such as `홍길동.png`, becomes `file1.png`.\
  When `zip.ts` packs the file again, entries that did not change are copied as they were compressed.
- **Opening pictures and PDFs:** `pages.ts` opens them.\
  It is loaded with PDF.js and the reading models only when the first such file is opened.\
  `ocr.ts` finds and reads lines with two PP-OCR models, and notes where in the picture each character is.\
  For a PDF its own text comes first.\
  Only lines that text does not cover, such as scans and form fields, are read from the picture of the page.\
  Lines are looked for on every page, so even a PDF of plain text takes about a second a page.
- **Masking pictures and PDFs:** each end of a painted value moves to the nearest gap between characters (`toGaps` in `page-text.ts`).\
  No stroke of the value is left, and a particle right after it is left uncovered where possible. Underlines and table lines are not taken for characters.\
  `pdf-writer.ts` writes a PDF anew. Each page is the painted picture with the masked text laid over it, invisible.\
  The extension hands over the new PDF even if it found nothing to mask.\
  A value can hide in too many places of the original to check them all.\
  In the extension, the content script hands the file over in parts, and the offscreen document (`offscreen/pages.ts`) reads and paints it.
- **Restoring:** files the AI made have no notes of places, so `restored-file.ts` goes through all of the XML.\
  It joins the pieces of text in a paragraph, finds placeholders in them with `restorations`, puts the original value in the first piece and clears the rest.\
  Attribute values such as link addresses are restored too, and text files are escaped to suit HTML, XML, JSON or CSV.

</details>

## Chrome extension

`apps/extension/` is built with [WXT](https://wxt.dev) and Svelte.\
The scripts on AI sites can send only the `warmup`, `paste`, `check`, `restore` and `pages` requests, and never get the mapping.

<details>
<summary><b>Models and storage</b>: the offscreen document, the mapping, settings and the settings file</summary>

- **Models:** a single `offscreen` document runs them for both the side panel and the AI sites.\
  It takes about 200 MB, so it is loaded when a chat box is clicked and closed after five minutes without use.\
  The manifest's `cross_origin_*_policy` isolates it so it can use several threads.
- **Models that read pictures:** they are not in the extension. They are downloaded from the demo site the first time a picture or PDF is uploaded (`lib/ocr-files.ts`).\
  They are cached and used only if they match the SHA-256 in `packages/files/src/ocr-files.json`. The CSP's `connect-src` names that site alone.\
  The address holds the model's `revision`. When a model changes, its old files stay on the site, so extensions already installed can still get them.
- **Mapping:** it is in `chrome.storage.session` (memory).\
  To keep original values off the disk, it is not carried over even when an update of the extension clears it.
- **Numbers:** when the mapping is cleared, the last number of each type stays in `chrome.storage.local`. No value is kept.\
  Counting goes on from there, so an old answer never gets another person's value. "Start over" (새로 시작) counts from 1 again.
- **Words to always mask:** they are in `chrome.storage.local` only if "save on this device" is on.
- **Settings:** the side panel and the options page share one `Settings.svelte`, and the values are in `chrome.storage.local`.\
  The offscreen document cannot read storage, so its address (`?model=off`) says whether to use the model, and it is opened again when that changes.
- **Settings file:** `lib/settings-file.ts` handles it. The mapping is left out, and only known values are read in.

</details>

<details>
<summary><b>On AI sites</b>: pasting, uploads, the preview, the check before sending, copying and showing originals</summary>

- **Pasting:** `ai.content.ts` gets a paste before the site does, stops it, and puts in only the masked text.\
  If it cannot mask, nothing goes in.\
  Pastes made up by the page (not `isTrusted`) are not masked.\
  Masking them would let a page probe the mapping.
- **Uploads:** `lib/upload.ts` gets files before the site does, stops them, and hands over masked copies.\
  The text is masked with the `paste` request, and pictures and PDFs are read and painted with the `pages` request.\
  For the file picker, the input is emptied right in its `input` event so the page cannot read the original.\
  If a picker is opened from an input that is not in the document, `ai-files.content.ts` puts it into the page just before it opens.
- **Preview:** `lib/preview.ts` leaves the focus in the chat box while it is open, so the caret stays where the text will go.\
  Enter and Esc are taken first by a capture listener on `window`, so the site does not send on that Enter.
- **Check before sending:** `lib/send-check.ts` gets Enter in the chat box and the send button (`send` in `sites.ts`) first.\
  It checks ahead with a `check` request whenever typing stops, and asks in the preview box only if there is personal data.\
  If the check fails or takes too long, nothing is sent, and it asks whether to check again or send as it is.\
  It leaves alone text boxes without a send button nearby, Enter during Korean composition, and events made up by the page.
- **Copying:** `ai-clipboard.content.ts`, on the page's side, reports what the site's copy button wrote without seeing the original values.\
  Only a copy within two seconds of a real click or key press is restored.\
  Nothing is restored if the site has permission to read the clipboard.
- **Showing originals:** `lib/peek.ts` finds placeholders under real mouse movements and selections.\
  Original values come one at a time through `restore` requests, and are shown only in a bubble in a closed shadow root.
- **Tabs that were already open:** a script added later runs after the site's own.\
  So it blocks pasting and file uploads, and asks for a reload.\
  Even if a paste from the right-click menu is blocked, the site may have received it first.\
  `ai-clipboard.content.ts` leaves a mark on the functions it wraps, so that an old and a new version do not both wrap the same function.\
  Change the name of the mark when you change how they are wrapped.

</details>

## Windows program

`apps/desktop/` is built with [Tauri 2](https://tauri.app). Its window holds the build of `apps/web` as it is.\
It needs [Rust](https://rustup.rs) and the C++ build tools of Visual Studio.

```
cd apps/desktop
npx tauri build --debug --no-bundle    # src-tauri/target/debug/hahoe-desktop.exe
npx tauri build --no-bundle            # for release: src-tauri/target/release/hahoe-desktop.exe
cargo test --manifest-path src-tauri/Cargo.toml
node test/install.mjs                  # test the installer (after building the release program)
```

<details>
<summary><b>Shortcuts and the clipboard</b>: pasting, and putting the original clipboard back</summary>

- **Flow:** on a shortcut, Rust hands the clipboard text to the page, and presses Ctrl+V once the page returns the masked text.\
  The page's side is `apps/web/src/desktop.ts`, and Rust's is `paste` in `src/main.rs`.
- **Putting the clipboard back:** the masked text is offered with delayed rendering, which tells when another program read it (`src/clipboard.rs`).\
  The original content is put back only after that, so even a slow program never pastes the original.\
  If nothing reads it, the masked text stays and a notice says so.
- **Clipboard history:** the masked text and the content put back are kept out of Windows clipboard history (Win+V) and sync between devices.
- **Mapping:** if pasting fails, the values of that text are taken out of the mapping again.\
  That is why pastes are handled one at a time.
- **Numbers:** ending the program clears the mapping, but the last number of each kind stays (`savedNumbers` in `options.ts`).\
  The next start goes on from there, so an old answer never gets another person's value. "Start over" (새로 시작) counts from 1 again.
- **A page that hangs:** the page answers a shortcut with `heard` at once.\
  Without an answer in five seconds, a Windows dialog says so and asks whether to restart.

</details>

<details>
<summary><b>Window and notices</b>: the title bar and command line options</summary>

- **Title bar:** the page's header takes the place of the Windows one (`apps/web/src/program-screen.ts`).
- **Window position:** the size and position are kept in `window.txt` in the data folder and used the next time (`src/place.rs`).
- **Quitting:** if the mapping has values when you quit from the tray, the page asks first.\
  If the page does not answer, the second try quits at once.
- **Saved settings:** the kinds to mask are always kept, and words to always mask only if the user turned that on (`apps/web/src/options.ts`).\
  The mapping is not saved.
- **Notices:** `src/notice.html`. They never contain original values.
- **Command line options:** `--hidden` starts without a window, `--quit` ends the running program, and `--check` only sees whether it starts and then ends.

</details>

<details>
<summary><b>Installer</b>: the menu opened by <code>irm … | iex</code></summary>

- **File:** `install.ps1` at the top of the repository. It is in use as soon as it is merged into `main`.\
  It has no BOM before the first character, as `iex` would read that as part of the command.
- **Download:** it takes `Hahoe-windows-x64.exe` from the release, and installs it only if it matches the SHA-256 GitHub gives.\
  When a release is published, `.github/workflows/windows.yml` builds this file and attaches it.
- **Place:** `%LOCALAPPDATA%\Programs\Hahoe`. It needs no administrator rights.
- **Blocked programs:** the program is not signed, so Windows or an antivirus may block it.\
  The download is tried with `--check`, and if it does not start, it is not installed and a message says so.
- **Tests:** they install, update and remove it in a temporary folder and a registry key made for the test.

</details>

## What to change together

- **Rules:** `packages/ko/src/rules.json`. [Adding rules](rules.md) has the fields and what to do after a change.
- **Adding an AI site:** add its address and send button selectors to `apps/extension/src/lib/sites.ts`.\
  This adds a site permission, so with the web store update Chrome turns the extension off and asks for permission again.
- **Panel logic of the extension:** svelte-check does not run on TypeScript 7.\
  So the logic is in `src/lib/panel.ts`, and `App.svelte` only connects it to the screen.
- **Texts on screen:** they are all in one file, `packages/texts/src/ko.ts`, and the code only uses their names.\
  Texts written in the HTML pages, and those the program shows without its page (`main.rs`), stay in those files.
- **English screens:** all the texts are there, but they are not turned on yet.\
  A build with the environment variable `HAHOE_ENGLISH=1` follows the browser's language, and the language can be chosen in the settings.\
  On the web page, you can also change the language with a button in the header.\
  The language can change after a screen has opened, so a text is read when it is shown, not kept in a constant of a module.\
  If the names in `en.ts` differ from those in `ko.ts`, the type check fails.\
  The texts of the HTML pages are paired with the Korean in `apps/web/src/page.en.ts` and `apps/extension/src/lib/pages.en.ts`, and a unit test fails when one is missing.\
  The two `english.spec.ts` files test the screens of an English build.\
  Set `HAHOE_ENGLISH=1` both when building and when testing.\
  The names of the kinds are in `packages/ko/src/english.ts`, and new placeholders are written like `[NAME1]`.\
  Each language has its own example texts. Addresses written in English are not found well yet, so the English examples have none.\
  The privacy policy, the descriptions of the app and the extension, the program's tray (`main.rs`) and the install menu are still only in Korean.
- **Third-party notices:** `third-party-notices.txt` in `apps/web/public/` and `apps/extension/src/public/`.\
  When `Cargo.lock` changes, regenerate the notices of the Rust libraries with `node scripts/rust-notices.mjs`.
- **What text is handled and where it is kept:** `apps/web/privacy.html` (with its effective date) and the extension's welcome page (`welcome`)
- **Colors and fonts:** `packages/theme/tokens.css`; values only the extension pages use are in `apps/extension/src/assets/tokens.css`
- **Start over:** the cleared text and mapping stay in the memory of that screen for 10 seconds, and can be brought back (`BRING_BACK_MS` in `motion.ts`).\
  If you change the time, also change the underline in `packages/theme/motion.css` and the privacy policy.
- **Motion:** `packages/theme/motion.css` and `apps/web/src/motion.ts`. It stops when animations are turned off in the system.
- **Documents:** the Korean documents have English versions, `README.en.md` and `docs/en/`. Change both.
