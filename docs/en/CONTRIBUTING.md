# Contributing

[한국어](../../CONTRIBUTING.md) · English

Report missed data, text masked by mistake and bugs as an [issue](https://github.com/Timu-code/hahoe/issues/new/choose).\
**Please use made-up values in the same format, never real personal data.**\
Report security problems, such as original text leaving the device, in private as the [security policy](SECURITY.md) says.\
You can write in English.

## Running it

Node.js 22.12 or later is needed.

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model   # download the detection model and more (once)
```

- **Demo:** run `npm run dev` and open [localhost:5173](http://localhost:5173).
- **Extension:** build it with `npm run build:extension`.\
  Turn on developer mode at `chrome://extensions`, press "Load unpacked" and choose the folder `apps/extension/.output/chrome-mv3`.
- **Desktop program:** install [Rust](https://rustup.rs), whichever system you use.\
  Windows also needs the C++ build tools of Visual Studio, a Mac the command line tools of Xcode, and Linux [the libraries that Tauri needs](https://v2.tauri.app/start/prerequisites/#linux).\
  Then run `npx tauri build` in `apps/desktop`.

## Folders

The code that finds, masks and restores is in `packages`. The demo, the extension and the desktop program share it.

| Folder | What it does |
|---|---|
| [packages/core](../../packages/core) | Masking and restoring, for text in any language |
| [packages/ko](../../packages/ko) | Korean: rules, particle correction, connecting the detection model |
| [packages/files](../../packages/files) | Reading files, making masked copies, restoring files |
| [packages/texts](../../packages/texts) | The texts on the screens |
| [packages/ui](../../packages/ui) | Shared colors, font and motion |
| [apps/web](../../apps/web) | The demo, which is also the screen of the desktop program |
| [apps/extension](../../apps/extension) | The Chrome extension (WXT, Svelte) |
| [apps/desktop](../../apps/desktop) | The shortcuts and clipboard of the desktop program (Tauri, Rust) |
| [train](../../train) | Training the detection model |
| [eval](../../eval) | Measuring the accuracy |
| [e2e](../../e2e) | Browser tests |

## Adding rules

Values with a fixed format, such as phone numbers, are found with regular expressions.\
Most new number formats need only one more rule.

1. Add an entry to [rules.json](../../packages/ko/src/rules.json). This one finds the registration numbers of Korean businesses.

   ```json
   {
     "id": "brn",
     "type": "BRN",
     "pattern": "(?<!\\d)\\d{3}-\\d{2}-\\d{5}(?!\\d)",
     "validate": "brn",
     "score": 0.95
   }
   ```

   | Name | What to write |
   |---|---|
   | `id` | The name of the rule, different from all the others |
   | `type` | The kind. Use one from [labels.ts](../../packages/ko/src/labels.ts). If none fits, add one there and to [english.ts](../../packages/ko/src/english.ts) |
   | `pattern` | A JavaScript regular expression |
   | `score` | A score from 0 to 1. When several rules find the same place, the one with the higher score is used |
   | `validate` | The name of a function that checks a checksum ([validators.ts](../../packages/ko/src/validators.ts)). Can be left out |
   | `context` | Words that must be near the value. Can be left out.<br>Example: `{ "window": 12, "before": ["보안코드"] }` finds a value only if 보안코드 (security code) is within the 12 characters before it |

2. Add examples that must be found and examples that must not, such as a number with one digit more, to [rules.test.ts](../../packages/ko/test/rules.test.ts).
3. Run the [evaluation](evaluation.md#measuring-it-yourself) before and after the change, and check that the number of missed and wrongly masked places does not go up.

## Pull requests

Run these commands before you send one. The browser tests also need Google Chrome.

```
npm run typecheck
npm test
npm run build && npm run build:extension
npx playwright install --no-shell chromium   # once
npm run e2e -- --project=chrome --project=extension
```

- Keep each pull request to one topic.
- Changes that people can see get a line each under "다음 판" (next version) at the top of the [changelog](../../CHANGELOG.md).\
  If there is no such heading, add one. If you do not write Korean, write the line in English in the pull request.
- When you change a Korean document, change its English version (`README.en.md`, `docs/en/`) too.
- Write the title of the pull request and the commit messages in English, in the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) format and in 72 characters or fewer.\
  The part in parentheses is the folder you changed. Example: `fix(extension): require Chrome 119`
