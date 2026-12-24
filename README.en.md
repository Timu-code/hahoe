<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ganpmjmbefafefagmjfgibgimjifmaeg?label=Chrome%20Web%20Store)](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) [![Detection model](https://img.shields.io/badge/model-hahoe--ko--pii--ner-ffd21e)](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[한국어](README.md) · English

**Masks the Korean personal data in the text and files you send to an AI chat<br>and puts it back in the answer with the right grammar, all on your own device.**

**[Open the demo](https://timu-code.github.io/hahoe/)** · [Chrome extension](#chrome-extension) · [Windows program](#windows-program) · [How it works](docs/en/how-it-works.md) · [Evaluation](docs/en/evaluation.md) · [Changelog](CHANGELOG.md) · [Roadmap](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc)

<img src="docs/assets/demo.webp" alt="The demo page: a customer inquiry is pasted and masked, its name, phone number and email move down into the mapping, and an AI answer about [이름1] comes back with the original values and matching particles" width="880">

<sub>The demo, with made-up values. Its screens are in Korean for now.</sub>

</div>

| | Text | In English |
|---|---|---|
| What you write | 김철수 고객님(010-1234-5678)께서 환불을 요청하셨습니다. | Customer Kim Cheolsu (010-1234-5678) asked for a refund. |
| What the AI gets | **[이름1]** 고객님(**[전화1]**)께서 환불을 요청하셨습니다. | Customer **[Name1]** (**[Phone1]**) asked for a refund. |
| What the AI answers | [이름1]이 환불을 요청했습니다. 연락처는 [전화1]입니다. | [Name1] asked for a refund. The number is [Phone1]. |
| What you read | 김철수**가** 환불을 요청했습니다. 연락처는 010-1234-5678입니다. | Kim Cheolsu asked for a refund. The number is 010-1234-5678. |

A word like `[이름1]` that stands in for the original value is called a placeholder. The original values stay on your device.

Hahoe (하회, "ha-hweh") is named after the wooden masks of Hahoe village in Andong, Korea.\
It puts a mask on the personal data in your text so you can ask an AI freely, and takes it off when the answer comes back.

## Features

- **Restores with the right grammar.** Korean particles change with the sound before them.\
  `[이름1]이` comes back as 김철수**가**, not 김철수이. Placeholders the AI rewrote, like `[이름 1]` or `[NAME1]`, are still recognized.
- **No server.** Finding, masking and restoring all happen on your device, and no usage data is collected.
- **Finds names and addresses too.** Rules find numbers.\
  A 14.7 MB [Korean NER model](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) finds names and addresses.
- **Works on files.** DOCX, HWPX, PDF, picture and text files become masked copies, and documents the AI makes are restored.
- **Can use made-up values instead.** If you turn it on in the settings, names, phone numbers\
  and emails get made-up values, such as 김도윤 instead of `[이름1]`.
- **Restores later too.** Export the mapping to a password-protected file,\
  and you can restore answers on another day or another device.
- **Says how much it misses.** The [evaluation](#evaluation) on public data comes with the mistakes it made.

Hahoe finds Korean personal data only for now, and its screens are in Korean.\
Detection models and screens for English, Japanese and other languages are planned.

## Chrome extension

Paste into ChatGPT, Claude or Gemini and copy the answers as usual.\
The extension does the masking and restoring.\
Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) (Chrome 119 or later).\
Edge and Naver Whale can install it from the same page.

| Feature | What it does |
|---|---|
| Masking | Masks pasted text and uploaded DOCX, HWPX, PDF, picture and text files before the site gets them |
| Check before sending | If a message you typed has personal data in it, asks before sending whether to mask it |
| Restoring on copy | When you copy an answer, puts the original values into the clipboard in place of the placeholders |
| Showing originals | Hover over or select a placeholder in an answer to see the original value in a bubble |

- The Hahoe icon in the toolbar opens the side panel.\
  That is where you mask text by hand, restore files the AI made, and change the settings.
- Reload AI tabs that were open before an install or update.\
  Hahoe cannot mask in them until then, so it blocks pasting and uploading files.
- The first time you upload a picture or PDF, the extension downloads the models that read text in pictures from the demo site.\
  They are about 15 MB and are downloaded only once.

## Windows program

Use it to send text outside the browser, such as in the ChatGPT and Claude desktop apps or KakaoTalk.\
One shortcut masks the text, and another restores the answer.

| Shortcut | What it does |
|---|---|
| Ctrl+Alt+V | Pastes the text you copied with its personal data masked, then puts the clipboard back as it was |
| Ctrl+Alt+C | Restores the AI answer you copied and puts it back on the clipboard |

Open PowerShell from the Start menu, paste this command and press Enter to open the installer menu.\
The same menu updates and removes the program. The menu and the program are in Korean.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

- It needs 64-bit Windows 10 (1809) or later and Microsoft Edge WebView2, but no administrator rights.
- The program has no code signature, so Windows or an antivirus may block it.\
  The installer then tells you why and installs nothing.
- Everything it needs is inside, including the detection model, so it also works offline.\
  It never sends your text or files off the PC.
- A plain Ctrl+V still pastes the original text. The shortcuts can be changed in the settings.

## Demo and app

The [demo](https://timu-code.github.io/hahoe/) needs no install. The first visit downloads about 17 MB, and after that it works offline.\
The first time you open a picture or PDF, it downloads the models that read text in pictures, about 15 MB more.

1. Paste text or open a DOCX, HWPX, PDF or picture file, and check the masked text.\
   Click a value to unmask or mask it again, and select anything that was missed to add it.
2. Copy the masked text into the AI chat. For a file, save the masked copy and upload that.
3. Paste the AI's answer and copy the restored one.\
   A file the AI made is opened with the restore file button (파일 되돌리기).

It can also be installed as an app on a computer or a phone.

- Chrome, Edge: press the install button (앱 설치) at the top of the page.
- iPhone, iPad: choose Add to Home Screen from the share menu in Safari.
- Android: the installed app shows up in the share menu.\
  It masks text shared from other apps and restores answers shared from AI apps.

## How it differs from an AI service's own settings

Settings such as opting out of training, temporary chats and deleting a chat take over after your text has reached the server.\
Hahoe works before that.\
Whichever setting you choose, what you send still goes to the server, and may be kept for safety checks or legal reasons.\
What Hahoe masked is only a placeholder there, even if the chat is kept or leaks. Use both together.

## Evaluation

| Data | Places to mask | Fully masked | Masked by mistake |
|---|---:|---:|---:|
| [KDPII](https://zenodo.org/records/10968609) test: 458 public Korean dialogues | 906 | **97.8%** | 44 |
| Synthetic documents v1: 24 | 105 | 95.2% | 2 |

These are the results of the default setup, rules and model together.\
The model was trained further on KDPII train, so the test set is the same kind of dialogue it learned from.\
Results for each set and the mistakes are in the [evaluation](docs/en/evaluation.md), and the training is described in [training](docs/en/training.md).

## Limits

- **It does not promise to find all personal data.** Check the masked text yourself before you send it.
- Names in Latin letters and birth dates without a cue are easily missed, and a common word is sometimes masked as a name.
- Text in pictures and scanned PDFs can be misread and so missed, more so in small print, handwriting and tilted photos.
- HWP and GIF files, and pictures inside documents, are not masked.
- Copying a restored answer puts the original personal data into the clipboard.\
  If Windows clipboard history (Win+V) or sync is on, the system keeps a copy or sends it to your other devices.\
  Text that the Windows program puts on the clipboard is left out of both the history and the sync.

## Documents

- [How it works](docs/en/how-it-works.md): what it finds, placeholders, and where the mapping is kept
- [Evaluation](docs/en/evaluation.md): the sets, how to read the numbers, and the weak spots left
- [Development](docs/en/development.md): running it, commands, and folders
- [Adding rules](docs/en/rules.md): the fields of rules.json and what to do after a change
- [Training the detection model](docs/en/training.md)
- [Security policy](docs/en/SECURITY.md)
- In Korean only: [privacy policy](https://timu-code.github.io/hahoe/privacy.html), [changelog](CHANGELOG.md)

## Issues and contributing

- Report missed values, text masked by mistake and bugs as an [issue](https://github.com/Timu-code/hahoe/issues/new/choose). English is fine.\
  **Please use made-up values of the same shape, never real personal data.**
- Report security problems, such as original text leaving the browser, in private as the [security policy](docs/en/SECURITY.md) says.
- To send code or rules, read [contributing](docs/en/CONTRIBUTING.md) first.

## License

- Code: [MIT](LICENSE)
- The detection model (Apache-2.0) and libraries bundled with Hahoe: [NOTICE](NOTICE)
- Full license texts: third-party notices of the [demo](apps/web/public/third-party-notices.txt), the [extension](apps/extension/src/public/third-party-notices.txt) and the [Windows program](apps/web/public/program-third-party-notices.txt)

ChatGPT, Claude and Gemini are trademarks of their owners.\
Hahoe is a personal project and is not affiliated with these companies.
