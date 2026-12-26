<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

**Masks the names, phone numbers and other personal data in Korean text you send to an AI,<br>and puts the real ones back in the answer. All on your own device.**

**[Try the demo without installing](https://timu-code.github.io/hahoe/)** · [Chrome extension](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) · [Windows program](#windows-program) · [User guide](docs/en/usage.md) · [한국어](README.md)

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ganpmjmbefafefagmjfgibgimjifmaeg?label=Chrome%20Web%20Store)](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) [![Detection model](https://img.shields.io/badge/model-hahoe--ko--pii--ner-ffd21e)](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<img src="docs/assets/demo.webp" alt="The demo page: a customer inquiry is pasted and masked, its name, phone number and email move down into the mapping, and an AI answer with [이름1] in it comes back with the original values and matching particles" width="880">

<sub>The demo, with made-up values. Its screens are in Korean for now.</sub>

</div>

<p align="center">
<picture>
  <source media="(max-width: 700px)" width="400" srcset="docs/assets/example-narrow.en.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/example-dark.en.svg">
  <img src="docs/assets/example.en.svg" width="880" alt="What you write: Our customer Kim Cheolsu (010-1234-5678) asked for a refund. What the AI gets: Our customer [Name1] ([Phone1]) asked for a refund. What the AI answers: [Name1] asked for a refund. The phone number is [Phone1]. What you read: Kim Cheolsu asked for a refund. The phone number is 010-1234-5678. The sentences are in Korean, and the particle 이 changes to 가 to fit the name.">
</picture>
</p>

Hahoe (하회, "ha-hweh") takes its name from the centuries-old [wooden masks](https://en.wikipedia.org/wiki/Hahoetal) of Hahoe, a village in Andong, Korea.\
Villagers wore them in a play that made fun of nobles and monks. A mask hides the face, not the words.\
Hahoe puts a mask on your personal data in the same way.

## Getting started

| Where you use it | What you need |
|---|---|
| ChatGPT, Claude, Gemini<br>in the browser | **[Chrome extension](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg)**<br>Text you paste is masked, and an answer you copy is restored |
| Anywhere you paste on Windows<br>(ChatGPT app, Slack, email, etc.) | **[Windows program](#windows-program)**<br>Ctrl+Alt+V pastes what you copied, masked. Ctrl+Alt+C restores an answer |
| Phones, any other AI service,<br>or without installing | **[Demo](https://timu-code.github.io/hahoe/)**<br>Paste text into a web page to mask it, and restore the answer there |

### Windows program

Open PowerShell, the command window of Windows, from the Start menu. Paste this command and press Enter.\
In the menu that opens, choose 설치 (install). Use the same command to update or remove the program.\
It runs on 64-bit Windows 10 or later, without administrator rights. The menu and the program are in Korean.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

## Features

- **Adjusts Korean particles.**\
  These noun endings change with the sound before them, much as "a" becomes "an" before a vowel.\
  When an answer says `[이름1]이`, it comes back as `김철수가`.
- **No server.** Finding, masking and restoring all happen on your device, and no usage statistics are collected.
- **Finds names and addresses too.** Values with a fixed format, such as phone numbers, are found with rules.\
  Names and addresses are found with a [Korean AI model](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) that runs on your device.
- **Masks files.** It makes masked copies of Word (DOCX), PDF, picture and text files.\
  HWPX files from Hancom Office, a Korean office suite, work too. Some files [cannot be masked](#good-to-know).

## Good to know

- **Check the masked text yourself before you send it.** Hahoe does not promise to find everything.\
  On public Korean dialogues, it fully masks 886 of 906 pieces of personal data, or 97.8% ([evaluation](docs/en/evaluation.md)).
- **Excel, DOC, GIF and HWP files cannot be masked.** Even with the Chrome extension, the original is uploaded as it is.\
  Save Excel as CSV, DOC as DOCX, and HWP (the older Hancom Office format) as HWPX, and they can be masked.\
  Pictures inside a document cannot be masked.
- **For now Hahoe is made for Korean text.** Its screens are in Korean too.\
  English, Japanese and other languages will be added.

## More

- **To learn more:** [user guide](docs/en/usage.md), [evaluation](docs/en/evaluation.md), [changelog](docs/en/CHANGELOG.md), and in Korean only, [roadmap](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc) and [privacy policy](https://timu-code.github.io/hahoe/privacy.html)
- **If you find a problem:** report missed data and bugs as an [issue](https://github.com/Timu-code/hahoe/issues/new/choose), in English or Korean.\
  Report security problems [in private](docs/en/SECURITY.md).
- **To change something yourself:** [Contributing](docs/en/CONTRIBUTING.md), [Training the detection model](docs/en/training.md)

## License

The code is under the [MIT](LICENSE) license.\
The licenses of the bundled detection model (Apache-2.0) and libraries are in the [NOTICE](NOTICE).\
ChatGPT, Claude and Gemini are trademarks of their owners.\
Hahoe is a personal project and is not affiliated with these companies.
