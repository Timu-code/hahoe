# Development

[한국어](../development.md) · English

[Architecture](architecture.md) says where the code runs and how, and [Contributing](CONTRIBUTING.md) has the format of commits and pull requests.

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

Turn on developer mode at `chrome://extensions` and load the built extension with "Load unpacked".

- `npm run fetch-model` downloads the models from fixed revisions on Hugging Face and checks their SHA-256.\
  If a download fails, it takes the same file from this repository's [releases](https://github.com/Timu-code/hahoe/releases?q=model), whose tags start with `model-`.
- On Linux (x64), `ONNXRUNTIME_NODE_INSTALL=skip npm install` skips the CUDA files (236 MB), which are not used.

## Commands

| Command | What it does |
|---|---|
| `npm run typecheck` | Type check |
| `npm test` | Unit tests. If the model has been downloaded, the tests with the real model run too |
| `npm run eval` | Scores the evaluation sets ([Evaluation](evaluation.md#running-it)) |
| `npm run build` | Builds the demo for release: `apps/web/dist`. Only this build has the CSP |
| `npm run preview` | Opens the built demo |
| `npm run build:extension` | Builds the Chrome extension: `apps/extension/.output/chrome-mv3` |
| `npm run zip:extension` | Makes the zip for the web store: `apps/extension/.output/hahoe-<version>-chrome.zip` |
| `npm run e2e` | Tests the built demo and extension in browsers. Run `build` and `build:extension` first |

### Browser tests

| Project | Browser | CI |
|---|---|---|
| chrome | Google Chrome as installed | Linux |
| firefox | Playwright's Firefox | Linux |
| webkit | Playwright's WebKit | macOS |
| android | Chromium emulating a Pixel 9 | Linux |
| iphone | WebKit emulating an iPhone 15 | macOS |
| extension | Chromium with the extension loaded | Linux |

To run only some of them, pick them as in `npm run e2e -- --project=chrome`. Playwright's browsers are downloaded once.

```
npx playwright install firefox webkit
npx playwright install --no-shell chromium
```

The extension is tested with the real clipboard on `e2e/extension/ai-site.html`, served at the addresses of the three AI sites.\
The tests cannot reach the demo site, and those that read pictures put the reading models in the extension's cache first.

### Desktop program

It needs [Rust](https://rustup.rs), and the C++ build tools of Visual Studio on Windows or the command line tools of Xcode on macOS.\
Linux needs [the libraries that Tauri lists](https://v2.tauri.app/start/prerequisites/#linux), and the program runs on X11 only.

```
cd apps/desktop
npx tauri build --debug    # src-tauri/target/debug/hahoe-desktop, on macOS also bundle/macos/Hahoe.app
npx tauri build            # for release: src-tauri/target/release/
cargo test --manifest-path src-tauri/Cargo.toml
node test/install.mjs                                      # test the installer for Windows (after building for release)
python3 test/install-unix.py <Hahoe.app or executable>     # test the installer for macOS and Linux
```

The installer tests install, update and remove the program in a temporary folder. On Windows they use a registry key made for the test.\
The test of the keyboard shortcuts and the clipboard (`test/keys.mjs`) presses real keys, so it runs only on GitHub's own macOS and Linux machines.

## Folders

```
packages/core/   the engine: overlaps, rule and dictionary detectors, masking and restoring (knows no language)
packages/ko/     the Korean pack: rules.json, validators, particle correction, connecting the detection model
packages/files/  files: reads DOCX, HWPX, text, PDF and pictures, writes masked copies, restores files the AI made
packages/texts/  the texts on the screens, and the screen language
packages/ui/     shared by the page and the extension: colors, font, list style, motion, marking found values, saving files
apps/web/        the demo page (Vite): screens, model worker, service worker, privacy policy
apps/extension/  the Chrome extension (WXT, Svelte): side panel, offscreen model, pasting on AI sites
apps/desktop/    the desktop program (Tauri 2, Rust): shortcuts, clipboard, tray, notices
train/           fine-tuning the detection model: data preparation, training, ONNX export (docs/en/training.md)
eval/            evaluation sets, scoring, results
e2e/             Playwright tests
scripts/         downloading the models, drawing the icons, making the notices of the Rust libraries
docs/            documents: the logo and pictures in assets/, the English versions in en/
```

## What to change together

- **Rules:** `packages/ko/src/rules.json`. [Adding rules](rules.md) has the fields and what to do after a change.
- **Adding an AI site:** add its address and send button selectors to `apps/extension/src/lib/sites.ts`.\
  This adds a site permission, so when the web store updates the extension, Chrome turns it off and asks for permission again.
- **Panel of the extension:** svelte-check does not run on TypeScript 7.\
  So the logic is in `src/lib/panel.ts`, and `App.svelte` only connects it to the screen.
- **Colors and fonts:** `packages/ui/src/tokens.css`. Values that only the extension's screens use are in `apps/extension/src/assets/tokens.css`.
- **Motion:** `packages/ui/src/motion.css` and `motion.ts`. It stops when animations are turned off in the system.
- **Start over:** the cleared text and mapping stay in the memory of that screen for 10 seconds, and can be brought back (`BRING_BACK_MS` in `motion.ts`).\
  If you change the time, also change the underline in `motion.css` and the privacy policy.
- **When it changes what text is handled or where it is kept:** `apps/web/privacy.html` (with its effective date) and the extension's welcome page (`welcome`)
- **Third-party notices:** `third-party-notices.txt` in `apps/web/public/` and `apps/extension/src/public/`.\
  When `Cargo.lock` changes, make the notices of the Rust libraries again with `node scripts/rust-notices.mjs`.
- **Documents:** each Korean document has an English version (`README.en.md`, `docs/en/`). Change both.\
  Another language is written for the people who read it: KakaoTalk becomes Slack and WhatsApp, and what only Korea has, such as HWPX or particles, is explained in a few words.

### Texts on screen

- The texts are together in `packages/texts/src/ko.ts`, and the code only uses their names.\
  Texts written in the HTML pages, and those the program shows without its page (`main.rs`), stay in those files.
- All the English texts are there too, but they are not turned on yet. A build with the environment variable `HAHOE_ENGLISH=1` turns them on.\
  It follows the browser's language, and the language can be changed in the settings or with the button in the header of the web page.\
  The two `english.spec.ts` files test the screens of an English build. Set `HAHOE_ENGLISH=1` when testing too.

| Texts | Korean | English |
|---|---|---|
| Texts used in the code | `packages/texts/src/ko.ts` | `packages/texts/src/en.ts` |
| Web page | `apps/web/index.html` | `apps/web/src/page.en.ts` |
| The extension's options and welcome pages | the `index.html` of each page | `apps/extension/src/lib/pages.en.ts` |
| Names and descriptions of the kinds of personal data | `packages/ko/src/labels.ts`, `packages/ko/src/partial.ts` | `packages/ko/src/english.ts` |

- If a text is missing in English, the type check (`en.ts`) or a unit test (the others) fails.
- The language can change after a screen has opened, so a text is read when it is shown, not kept in a constant of a module.
- Each language has its own example texts. Addresses written in English are not found reliably yet, so the English examples have none.
- The privacy policy, the descriptions of the app and the extension, the program's tray (`main.rs`) and the install menu are still only in Korean.
