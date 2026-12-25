# Contributing

[한국어](../../CONTRIBUTING.md) · English

Report missed data, text masked by mistake and bugs as an [issue](https://github.com/Timu-code/hahoe/issues/new/choose).\
**Please use made-up values of the same shape, never real personal data.**\
Report security problems, such as original text leaving the device, in private as the [security policy](SECURITY.md) says.\
You can write in English.

## Running it

Node.js 22.12 or later is needed.

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model       # download the detection model and more (once)
npm run dev               # demo: http://localhost:5173
npm run build:extension   # extension: apps/extension/.output/chrome-mv3
```

Turn on developer mode at `chrome://extensions` and load the built extension with "Load unpacked".\
For the Windows program, install [Rust](https://rustup.rs) and the C++ build tools of Visual Studio, and run `npx tauri build --no-bundle` in `apps/desktop`.

## Folders

The demo, the extension and the Windows program all find, mask and restore with the same code in `packages/`.

```
packages/core/    masking and restoring (the part that knows no language)
packages/ko/      Korean: rules (rules.json), particle correction, connecting the detection model
packages/files/   reading files, making masked copies, restoring files
packages/texts/   the texts on the screens
packages/ui/      shared colors, font and motion
apps/web/         the demo, which is also the screen of the Windows program
apps/extension/   the Chrome extension (WXT, Svelte)
apps/desktop/     the shortcuts and clipboard of the Windows program (Tauri, Rust)
train/            training the detection model
eval/             measuring the accuracy
e2e/              browser tests
```

## Adding rules

Values with a fixed format, such as phone numbers, are found with the regular expressions in [rules.json](../../packages/ko/src/rules.json).\
Most new number formats need only one more entry there.\
This one finds the registration numbers of Korean businesses.

```json
{
  "id": "brn",
  "type": "BRN",
  "pattern": "(?<!\\d)\\d{3}-\\d{2}-\\d{5}(?!\\d)",
  "validate": "brn",
  "score": 0.95
}
```

- `type` is the kind. For a new kind, add its name to [labels.ts](../../packages/ko/src/labels.ts) and [english.ts](../../packages/ko/src/english.ts).
- `score` is a score from 0 to 1. When several rules find the same place, the one with the higher score is used.
- `validate` takes the name of a function that checks a checksum ([validators.ts](../../packages/ko/src/validators.ts)), and `context` the words that must come before or after the value.\
  Both can be left out.
- Add examples that match and examples that do not to [rules.test.ts](../../packages/ko/test/rules.test.ts).
- Run `npm run eval` and check that no more is missed or masked by mistake than before ([evaluation](evaluation.md)).

## Pull requests

Run these commands before you send one.\
The browser tests need Google Chrome, and Chromium downloaded once with `npx playwright install --no-shell chromium`.

```
npm run typecheck
npm test
npm run build && npm run build:extension
npm run e2e -- --project=chrome --project=extension
```

- Keep each pull request to one topic.
- Changes that people can see get a line each under "다음 판" (next version) at the top of the [changelog](../../CHANGELOG.md).\
  If there is no such heading, add one. If you do not write Korean, write the line in English in the pull request.
- When you change a Korean document, change its English version (`README.en.md`, `docs/en/`) too.
- Write the title of the pull request and the commit messages in English, in the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) format and in 72 characters or fewer.\
  The part in parentheses is the folder you changed. Example: `fix(extension): require Chrome 119`
