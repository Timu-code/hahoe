# Architecture

[한국어](../architecture.md) · English

The demo, the Chrome extension and the Windows program find, mask and restore with the same engine and the same Korean pack.\
[How it works](how-it-works.md) says what is done and in what order. This page says where the code for it runs, and how.

| | Screens | The detection model runs in | The mapping is in |
|---|---|---|---|
| Demo, installed app | `apps/web` | A worker of the page | The page's memory |
| Windows program | `apps/web` | A worker of the page | The page's memory |
| Chrome extension | `apps/extension` | A worker of the offscreen document | `chrome.storage.session` |

## Engine and language pack

- **The engine** (`packages/core`) knows no language. It runs several detectors and settles their overlaps (`detectAll`),\
  and masks and restores while it remembers values and numbers (`MaskSession`).
- **The Korean pack** (`packages/ko`) fills in one `LanguagePack` (`packages/core/src/types.ts`).\
  It has the names of placeholders, how to correct particles, the first part to leave when masking only a part, and how to pick and find made-up values.
- **The detection model** needs transformers.js and ONNX Runtime, so it is loaded apart from the Korean pack (`@hahoe/ko/model`).

### Format of the mapping

It holds kinds and numbers instead of placeholders.

```
{ format: "hahoe-mapping", version: 1, entries: [{ type, n, original, shown? }] }
```

- The language pack's `label()` gives the name used in a placeholder.\
  Restoring reads every name that `labels()` gives, ignoring case.\
  That is why the Korean pack takes both `[이름1]` and `[NAME1]`.
- A value replaced with a made-up one has the made-up one in `shown`.
- `MaskSession.fromMapping()` also reads the `{ tag, original, type }` arrays saved before 0.6.
- `packages/core/src/locked.ts` locks and opens exported files.

## Web page

The demo and the app installed on a phone or a PC are the same page, `apps/web`.

- **Model worker:** it starts from a blob URL and so inherits the page's CSP. The CSP is in a `<meta>` tag, not a header.
- **Cross-origin isolation:** the service worker (`src/sw.ts`) adds the COOP and COEP headers that GitHub Pages cannot send.\
  ONNX Runtime needs them to use several threads. The first visit, before the service worker takes over, runs on one.
- **Cache:** the page is saved on install, and the detection model and the WASM runtime when they are first loaded.\
  People who keep the model turned off never download a new version of it.
- **Updates:** the mapping is in the tab's memory, so the service worker does not change a tab in use.\
  A new version comes in once all tabs are closed and opened again.
- **Installed app:** the manifest is in `vite.config.ts`, and `scripts/app-icons.mjs` makes the icons.\
  With "대응표 유지" (keep the mapping) on, the mapping is kept in sessionStorage too (`src/keep.ts`).
- **Receiving shares:** text from the Android share menu comes by POST, so it is not left in an address or the history, and only the service worker answers.\
  The text is not stored but handed to a page opened with `#shared` (`src/share.ts`).\
  Text with placeholders is restored, and other text is masked.
- **Phone layout:** `public/theme.js` sets `data-app` before the first paint if the page is an installed app on a touch screen.\
  Then `src/app-screen.ts` splits the steps into two tabs and moves the mapping, the settings and the information into `<dialog>`s.

## Files

It is all in `packages/files/src`, and the three apps share it.

- **Opening:** `documents.ts` unpacks the zip of a DOCX or HWPX with `DecompressionStream` and collects only the text from the XML.\
  HWPX is the document format of Hancom Office, a Korean office suite, and HWP is its older one.\
  It notes where in the XML each character came from. For HWP and old DOC files it only explains how to open them.
- **Saving a masked copy:** `masked-file.ts` puts placeholders only in the places noted, and masks values in field codes, links and charts too.\
  Mail and phone links whose address is not in the text are emptied, and a chart counts as an object left as it is.\
  Properties, comments, tracked changes, the preview of the first page, alt text and XML comments are emptied or removed.\
  A picture with a name that a person gave it, such as `홍길동.png` (Hong Gildong), becomes `file1.png`.\
  When `zip.ts` packs the file again, entries that did not change are copied as they were compressed.
- **Opening pictures and PDFs:** `pages.ts` opens them. It is loaded with PDF.js and the reading models only when the first such file is opened.\
  `ocr.ts` finds and reads lines with two PP-OCR models, and notes where in the picture each character is.\
  A PDF's own text comes first, and only lines that text does not cover, such as scans and form fields, are read from the picture of the page.\
  Lines are looked for on every page, so even a PDF of plain text takes about a second a page.
- **Masking pictures and PDFs:** when a value is painted over, each end moves to the nearest gap between characters (`toGaps` in `page-text.ts`).\
  No stroke of the value is left, and a particle right after it is left uncovered where possible. Underlines and table lines are not taken for characters.\
  `pdf-writer.ts` writes a PDF anew. Each page is the painted picture, with the masked text laid over it, invisible.
- **Restoring:** files the AI made have no notes of places, so `restored-file.ts` goes through all of the XML.\
  It joins the pieces of text in a paragraph to find placeholders (`restorations`), puts the original value in the first piece and clears the rest.\
  Attribute values such as link addresses are restored too, and text files are escaped to suit HTML, XML, JSON or CSV.

## Chrome extension

`apps/extension` is built with [WXT](https://wxt.dev) and Svelte.\
The scripts on AI sites can send only a fixed set of requests (`SITE_REQUESTS` in `messages.ts`), and never get the mapping.

### Models and storage

- **Model:** a single offscreen document runs it for both the side panel and the AI sites.\
  It takes about 200 MB, so it is loaded when a chat box is clicked and closed after five minutes without use.\
  The manifest's `cross_origin_*_policy` isolates it, so it runs on several threads.
- **Models that read text in pictures:** they are not in the extension. They are downloaded from the demo site the first time a picture or PDF is uploaded (`lib/ocr-files.ts`).\
  They are cached and used only if they match the SHA-256 in `packages/files/src/ocr-files.json`.\
  That site is the only address added to the CSP's `connect-src`.\
  The address holds the model's `revision`.\
  When a model changes, its old files stay on the site, so extensions already installed can still get them.
- **Mapping:** it is in `chrome.storage.session` (memory).\
  To keep original values off the disk, it is not carried over even when an update of the extension clears it.
- **Numbers:** when the mapping is cleared, the last number of each kind stays in `chrome.storage.local`. No value is kept.\
  Counting goes on from there, so an old answer never gets another person's value. "새로 시작" (start over) counts from 1 again.
- **Settings:** the side panel and the options page share one `Settings.svelte`, and the values are in `chrome.storage.local`.\
  Words always masked are there only if "이 기기에 저장" (save on this device) is on.\
  The offscreen document cannot read storage, so its address (`?model=off`) says whether to use the model, and it is opened again when that changes.
- **Settings file:** `lib/settings-file.ts` handles it. The mapping is left out, and only known values are read in.

### On AI sites

- **Pasting:** `ai.content.ts` gets a paste before the site does, stops it, and puts in only the masked text. If it cannot mask, nothing goes in.\
  Pastes made up by the page (not `isTrusted`) are not masked. Masking them would let a page probe the mapping.
- **Uploads:** `lib/upload.ts` gets files before the site does, stops them, and hands over masked copies.\
  Text is masked with the `paste` request. Pictures and PDFs are handed over in parts with the `pages` request, and the offscreen document reads and paints them.\
  A PDF is replaced by the one written anew even if nothing to mask was found. A value can hide in too many places of the original to check them all.\
  For the file picker, the input is emptied right in its `input` event, so the page cannot read the original.\
  If a picker is opened from an input that is not in the document, `ai-files.content.ts` puts that input into the page just before it opens.
- **Preview:** `lib/preview.ts` leaves the focus in the chat box while it is open, so the place where the text will go is kept.\
  A capture listener on `window` takes Enter and Esc first, so the site does not send on that Enter.
- **Check before sending:** `lib/send-check.ts` gets Enter in the chat box and the send button (`send` in `sites.ts`) first.\
  It checks ahead with a `check` request whenever typing stops, and asks in the preview window only if there is personal data.\
  If the check fails or takes too long, nothing is sent, and it asks whether to check again or send as it is.\
  It leaves alone text boxes without a send button nearby, Enter while a Korean syllable is still being typed, and events made up by the page.
- **Copying:** `ai-clipboard.content.ts`, on the page's side, reports what the site's copy button wrote, without seeing original values.\
  Only a copy within two seconds of a real click or key press is restored, and nothing is restored if the site has permission to read the clipboard.
- **Showing originals:** `lib/peek.ts` finds placeholders under real mouse movements and selections.\
  Original values come one at a time through `restore` requests, and are shown only in a bubble in a closed shadow root.
- **Tabs that were already open:** a script added later runs after the site's own.\
  So it blocks pasting and file uploads, and asks for a reload.\
  Even if a paste from the right-click menu is blocked, the site may have received it first.\
  `ai-clipboard.content.ts` leaves a mark on the functions it wraps, so that an old and a new version do not both wrap the same function.\
  Change the name of the mark when you change how they are wrapped.

## Windows program

`apps/desktop` is built with [Tauri 2](https://tauri.app). Its window holds the build of `apps/web` as it is.\
Rust does only what a page cannot: the shortcuts, the clipboard and the tray.

### Shortcuts and the clipboard

- **Flow:** on a shortcut, Rust hands the clipboard text to the page. When the page returns the masked text, Rust presses Ctrl+V for the user.\
  The page's side is `apps/web/src/desktop.ts`, and Rust's is `paste` in `src/main.rs`.
- **Putting the clipboard back:** the masked text is offered with delayed rendering, which tells when another program read it (`src/clipboard.rs`).\
  The original content is put back only after that, so even a slow program never pastes the original.\
  If nothing reads it, the masked text stays and a notice says so.
- **Clipboard history:** the masked text and the content put back are kept out of the clipboard history of Windows (Win+V) and the sync between devices.
- **Mapping:** if pasting fails, the values of that text are taken out of the mapping again. That is why pastes are handled one at a time.
- **Numbers:** the last number of each kind stays even when the program is ended (`savedNumbers` in `options.ts`).\
  The next start goes on from there, as in the extension, and "새로 시작" (start over) counts from 1 again.
- **A page that hangs:** the page answers a shortcut with `heard` at once.\
  Without an answer in five seconds, a Windows dialog says so and asks whether to restart.

### Window and notices

- **Title bar:** the page's header takes the place of the Windows one (`apps/web/src/program-screen.ts`).
- **Window position:** the size and position are written to `window.txt` in the data folder, and the window opens there the next time (`src/place.rs`).
- **Quitting:** if the mapping has values when you quit from the tray, the page asks first.\
  If the page does not answer, the second try quits at once.
- **Saved settings:** the kinds to mask are always kept, and words always masked only if the user turned that on (`apps/web/src/options.ts`).\
  The mapping is not saved.
- **Notices:** `src/notice.html`. They never contain original values.
- **Command line options:** `--hidden` starts without a window, and `--quit` ends the running program.\
  `--check` only sees whether it starts, and then ends.

### Installer

- **File:** `install.ps1` at the top of the repository. It is in use as soon as it is merged into `main`.\
  It has no BOM before the first character, as `iex` would read that as part of the command.
- **Download:** it takes `Hahoe-windows-x64.exe` from the release, and installs it only if it matches the SHA-256 that GitHub gives.\
  When a release is published, `.github/workflows/windows.yml` builds this file and attaches it.
- **Place:** `%LOCALAPPDATA%\Programs\Hahoe`. It uses no administrator rights.
- **Blocked programs:** the program is not signed, so Windows or an antivirus may block it.\
  The downloaded file is tried with `--check`, and if it does not start, it is not installed and a message says so.
