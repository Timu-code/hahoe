<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

**Masks the Korean personal data in the text and files you send to an AI chat<br>and puts it back in the answer with the right grammar, all on your own device.**

**[Open the demo](https://timu-code.github.io/hahoe/)** · [Chrome extension](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) · [Windows program](#windows-program) · [User guide](docs/en/usage.md) · [한국어](README.md)

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ganpmjmbefafefagmjfgibgimjifmaeg?label=Chrome%20Web%20Store)](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) [![Detection model](https://img.shields.io/badge/model-hahoe--ko--pii--ner-ffd21e)](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<img src="docs/assets/demo.webp" alt="The demo page: a customer inquiry is pasted and masked, its name, phone number and email move down into the mapping, and an AI answer about [이름1] comes back with the original values and matching particles" width="880">

<sub>The demo, with made-up values. Its screens are in Korean for now.</sub>

</div>

<p align="center">
<picture>
  <source media="(max-width: 700px)" width="400" srcset="docs/assets/example-narrow.en.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/example-dark.en.svg">
  <img src="docs/assets/example.en.svg" width="880" alt="What you write: Our customer Kim Cheolsu (010-1234-5678) asked for a refund. What the AI gets: Our customer [Name1] ([Phone1]) asked for a refund. What the AI answers: [Name1] asked for a refund. The phone number is [Phone1]. What you read: Kim Cheolsu asked for a refund. The phone number is 010-1234-5678. The sentences are in Korean, and the particle 이 changes to 가 to fit the name.">
</picture>
</p>

Hahoe (하회, "ha-hweh") is named after a village in Andong, Korea, known for its centuries-old [wooden masks](https://en.wikipedia.org/wiki/Hahoetal).\
Villagers wore them in a play that made fun of nobles and monks. A mask hides the face, not the words.\
Hahoe puts a mask on your personal data to ask the AI, and takes the mask off when the answer comes back.

## Getting started

| Where you use AI | What to pick | How to use it |
|---|---|---|
| ChatGPT, Claude, Gemini on the web | [Chrome extension](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) | Paste as usual, and copy the answer |
| Desktop apps, such as Slack or WhatsApp | [Windows program](#windows-program) | Ctrl+Alt+V masks and pastes, Ctrl+Alt+C restores and copies |
| Phones, other AI services | [Demo](https://timu-code.github.io/hahoe/) | Mask and restore on the page without installing anything. It can also be installed as an app |

Uploading files, the settings and things to know are in the [user guide](docs/en/usage.md).

### Windows program

Open PowerShell from the Start menu, paste this command and press Enter to open the installer menu.\
You can also update or remove the program from the same menu. The menu and the program are in Korean.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

## Features

- **Restores with the right grammar.** Korean particles (noun endings) change with the sound before them, much as "a" becomes "an" before a vowel: `[이름1]이` comes back as 김철수**가**. Placeholders the AI rewrote, like `[NAME1]`, are still recognized.
- **No server.** Finding, masking and restoring all happen on your device, and no usage data is collected.
- **Finds names and addresses too.** Rules find numbers, and a 14.7 MB [Korean NER model](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) finds names and addresses.
- **Works on files.** DOCX, PDF, picture and text files become masked copies, and so do HWPX files from Hancom Office, a Korean office suite. Documents the AI makes are restored.
- **Not the same as an AI service's own settings.** Opting out of training and temporary chats take over after your text has reached the server. Hahoe works before that.

## Accuracy and limits

Of the 906 pieces of personal data in 458 public Korean dialogues ([KDPII](https://zenodo.org/records/10968609) test), Hahoe **fully masked 97.8%**. It also masked 44 pieces of text that were not personal data.\
The detection model learned from the same kind of dialogue, so it may miss more in other text. The full results are in the [evaluation](docs/en/evaluation.md).

- **It does not promise to find all personal data.** Check the masked text yourself before you send it.
- Text in pictures and scanned PDFs can be misread and so missed. GIF files, HWP files (the older format of Hancom Office) and pictures inside documents are not masked.
- For now Hahoe finds Korean personal data only, and its screens are in Korean. Detection models and screens for English, Japanese and other languages are planned.

## Documents

- [User guide](docs/en/usage.md): the extension, the Windows program, the demo and the app, settings, and the mapping
- [How it works](docs/en/how-it-works.md): what it finds, placeholders, and where the mapping is kept
- [Evaluation](docs/en/evaluation.md): the data, how to read the numbers, and the weak spots left
- [Development](docs/en/development.md), [adding rules](docs/en/rules.md), [training the detection model](docs/en/training.md)
- [Security policy](docs/en/SECURITY.md), [roadmap](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc)
- In Korean only: [privacy policy](https://timu-code.github.io/hahoe/privacy.html), [changelog](CHANGELOG.md)

## Issues and contributing

Report missed values, text masked by mistake and bugs as an [issue](https://github.com/Timu-code/hahoe/issues/new/choose). English is fine. **Please use made-up values of the same shape, never real personal data.**\
Report security problems as the [security policy](docs/en/SECURITY.md) says, not in a public issue. To send code or rules, read [contributing](docs/en/CONTRIBUTING.md) first.

## License

The code is under the [MIT](LICENSE) license. The licenses of the bundled detection model (Apache-2.0) and libraries are in the [NOTICE](NOTICE).\
ChatGPT, Claude and Gemini are trademarks of their owners. Hahoe is a personal project and is not affiliated with these companies.
