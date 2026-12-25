<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

**Masks the names, phone numbers and other personal data in Korean text you send to an AI,<br>and puts the real ones back in the answer. All on your own device.**

**[Try it without installing](https://timu-code.github.io/hahoe/)** · [Chrome extension](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) · [Windows program](#windows-program) · [User guide](docs/en/usage.md) · [한국어](README.md)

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

Hahoe (하회, "ha-hweh") takes its name from the centuries-old [wooden masks](https://en.wikipedia.org/wiki/Hahoetal) of Hahoe, a village in Andong, Korea.\
Villagers wore them in a play that made fun of nobles and monks. A mask hides the face, not the words.\
Hahoe puts a mask on your personal data in the same way.

## Getting started

| Where you use it | What you need |
|---|---|
| ChatGPT, Claude, Gemini<br>in the browser | **[Chrome extension](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg)**<br>Text you paste is masked, and an answer you copy is restored |
| ChatGPT and Claude desktop apps,<br>Slack, WhatsApp | **[Windows program](#windows-program)**<br>Ctrl+Alt+V pastes the text you copied, masked. Ctrl+Alt+C restores an answer you copied |
| Phones, other AI services | **[Demo](https://timu-code.github.io/hahoe/)**<br>Mask and restore on a web page without installing anything |

### Windows program

Open PowerShell from the Start menu, paste this command and press Enter.\
In the menu that opens, choose 설치 (install). It needs 64-bit Windows 10 or later, and no administrator rights.\
The same command also updates and removes it. The menu and the program are in Korean.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

## Features

- **Adjusts Korean particles.**\
  These noun endings change with the sound before them, much as "a" becomes "an" before a vowel.\
  When an answer says `[이름1]이`, it comes back as `김철수가`.
- **No server.** Finding, masking and restoring all happen on your device, and no usage statistics are collected.
- **Finds names and addresses too.**\
  Numbers are found by their formats, names and addresses with a [Korean AI model](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) on your device.
- **Masks files.** It makes masked copies of Word (DOCX), PDF, picture and text files.\
  HWPX files from Hancom Office, a Korean office suite, work too.

## Good to know

- **Check the masked text yourself before you send it.** Hahoe does not promise to find everything.\
  On public Korean dialogues, it fully masked 886 of 906 pieces of personal data (97.8%) and missed 13.\
  It masked 7 only in part, and it also masked 44 pieces of text that were not personal data ([evaluation](docs/en/evaluation.md)).
- **Excel, DOC, GIF and HWP files cannot be masked.** Even with the extension, the original is uploaded as it is.\
  Save Excel as CSV, DOC as DOCX, and HWP (the older Hancom Office format) as HWPX, and they can be masked.\
  Pictures inside a document stay unmasked.
- For now Hahoe is made for Korean text, and its screens are in Korean.\
  English, Japanese and other languages will be added.

## More

- [User guide](docs/en/usage.md), [roadmap](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc), and in Korean only, [privacy policy](https://timu-code.github.io/hahoe/privacy.html) and [changelog](CHANGELOG.md)
- Report missed data and bugs as an [issue](https://github.com/Timu-code/hahoe/issues/new/choose), in English or Korean, and security problems [in private](docs/en/SECURITY.md).
- To change or add something yourself, see [Contributing](docs/en/CONTRIBUTING.md) and [Training the detection model](docs/en/training.md).

## License

The code is under the [MIT](LICENSE) license.\
The licenses of the bundled detection model (Apache-2.0) and libraries are in the [NOTICE](NOTICE).\
ChatGPT, Claude and Gemini are trademarks of their owners.\
Hahoe is a personal project and is not affiliated with these companies.
