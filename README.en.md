<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

**Masks names and phone numbers in text before you send it to an AI,<br>then restores the original values in the answer. Masking and restoring both happen on your device.**

**[Try it in your browser, no installation needed](https://hahoe.timu.kr/)** · [Chrome extension](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) · [Windows program](#windows-program) · [User guide](docs/en/usage.md) · [한국어](README.md)

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ganpmjmbefafefagmjfgibgimjifmaeg?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) [![Korean model](https://img.shields.io/badge/Korean%20model-hahoe--ko--pii--ner-e8b000?logo=huggingface)](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) [![English model](https://img.shields.io/badge/English%20model-hahoe--en--pii--ner-e8b000?logo=huggingface)](https://huggingface.co/Timu-code/hahoe-en-pii-ner) [![license](https://img.shields.io/badge/license-MIT-blue?logo=opensourceinitiative&logoColor=white)](LICENSE)

<img src="docs/assets/demo.en.webp" alt="The demo page: the name, address and phone number in a pasted text are replaced with placeholders, the mapping lists both, and an AI answer with [NAME1] in it comes back with the original values" width="880">

</div>

Hahoe (하회, "ha-hweh") takes its name from the centuries-old [wooden masks](https://en.wikipedia.org/wiki/Hahoetal) of Hahoe, a village in Andong, Korea.\
Villagers wore them in a play that made fun of nobles and monks. A mask hides the face, not the words.\
Hahoe puts a mask on your personal data in the same way.

## Why Hahoe

Hand an AI a customer message or an email, and it gets other people's names and phone numbers too.\
In a [2026 survey by the Korea Press Foundation](https://journalist.or.kr/news/article.html?no=61638) (article in Korean), 37.2% of people in Korea who use generative AI said they had entered someone else's personal data, such as names, photos or conversations.

Data entered this way has already caused trouble.

- In New South Wales, Australia, a temporary staff member uploaded data on 2,031 people from a flood recovery program to an AI tool that had not been approved. The state authority [reported it as a data breach](https://www.nsw.gov.au/departments-and-agencies/nsw-reconstruction-authority/resilient-homes-program-data-breach).
- In July 2026, Claude chats that people had shared by link [showed up in Google search](https://techcrunch.com/2026/07/27/psa-your-claude-shared-chats-and-artifacts-may-have-ended-up-on-google/). Some reportedly held health records, or the names and phone numbers of children.

If you change the name to "Customer A" first, you have to look up who that was when the answer comes.\
Hahoe masks the personal data before you send it and puts it back in the answer for you.

<p align="center">
<picture>
  <source media="(max-width: 700px)" width="400" srcset="docs/assets/example-narrow.en.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/example-dark.en.svg">
  <img src="docs/assets/example.en.svg" width="880" alt="What you write: Write a reply to Emily Carter. Questions go to 212-555-0147. What the AI gets: Write a reply to [NAME1]. Questions go to [PHONE1]. What the AI answers: Dear [NAME1], please call [PHONE1] with any questions. What you read: Dear Emily Carter, please call 212-555-0147 with any questions.">
</picture>
</p>

## Getting started

The web demo detects personal data in both Korean and English text. In version 0.7.2, the Chrome extension and the Windows program detect it only in Korean text.

| Where you use it | What you need |
|---|---|
| ChatGPT, Claude, Gemini<br>in the browser | **[Chrome extension](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg)**<br>Text you paste is masked, and an answer you copy is restored |
| Anywhere you paste on Windows<br>(ChatGPT app, Slack, email, etc.) | **[Windows program](#windows-program)**<br>Ctrl+Alt+V pastes what you copied, masked. Ctrl+Alt+C restores an answer you copied |
| On a phone, with any other AI<br>service, or without installing | **[Demo](https://hahoe.timu.kr/)**<br>Paste text into a web page to mask it, and restore the answer there |

Always look over the masked text before you send it. Hahoe [can miss some personal data](#good-to-know).

### Windows program

Open PowerShell, a command window that comes with Windows, from the Start menu.\
Paste this command and press Enter. In the menu that opens, choose Install.\
Use the same command to update or remove the program.\
It runs on 64-bit Windows 10 or later, without administrator rights.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

## Features

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/features/no-server-dark.en.svg">
  <img src="docs/assets/features/no-server.en.svg" width="420" alt="Find, mask and restore, all on your device">
</picture>

**No server.** Finding, masking and restoring all happen on your device, and no usage statistics are collected. [A short video](docs/assets/offline.en.mp4) shows it working with the internet off.

</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/features/finds-dark.en.svg">
  <img src="docs/assets/features/finds.en.svg" width="420" alt="Rules find a phone number, the AI model finds a name and an address, and placeholders replace all three">
</picture>

**Finds names and addresses too.** Values with a fixed format, such as phone numbers, are found with rules. Names and addresses are found with AI models that run on your device, one for [English](https://huggingface.co/Timu-code/hahoe-en-pii-ner) and one for [Korean](https://huggingface.co/Timu-code/hahoe-ko-pii-ner).

</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/features/files-dark.en.svg">
  <img src="docs/assets/features/files.en.svg" width="420" alt="Lines with personal data are masked in DOCX, PDF, picture, text and HWPX files">
</picture>

**Masks files.** It makes masked copies of Word (DOCX), PDF, picture and text files. HWPX files from Hancom Office, a Korean office suite, work too. Some files [cannot be masked](#good-to-know).

</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/features/particles-dark.en.svg">
  <img src="docs/assets/features/particles.en.svg" width="420" alt="The AI's answer in Korean, [이름1]이, comes back as 김철수가">
</picture>

**Adjusts Korean particles.** Short endings on Korean nouns change with the sound before them, much as "a" becomes "an". When an answer in Korean says `[이름1]이`, it comes back as `김철수가`: `이` becomes `가` to fit the name.

</td>
</tr>
</table>

## Good to know

- **Hahoe does not find all personal data.** That is why you should check the masked text yourself before you send it.\
  In made-up English texts, it fully masks 504 of 524 pieces of personal data (96.2%).\
  In public Korean dialogues, it fully masks 883 of 906 (97.5%). See the [evaluation](docs/en/evaluation.md).
- **Excel, DOC, GIF and HWP files cannot be masked.** Even with the Chrome extension, the original is uploaded as it is.\
  Save Excel as CSV, DOC as DOCX, and HWP (the older Hancom Office format) as HWPX, and they can be masked.\
  Pictures, charts and attached files inside a document cannot be masked.
- **Once you close the browser or the program, earlier answers can no longer be restored.** The mapping, the list of what was replaced with what, is deleted.\
  In the demo, the mapping is also deleted when you close or reload the tab. To restore an answer later, [save the mapping to a file](docs/en/usage.md#the-mapping).
- **In text that is neither English nor Korean, it may miss names and addresses.** Japanese and other languages will be added.

## More

- **To learn more:** [user guide](docs/en/usage.md), [evaluation](docs/en/evaluation.md), [changelog](docs/en/CHANGELOG.md), [privacy policy](https://hahoe.timu.kr/privacy.en.html), and in Korean only, the [roadmap](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc)
- **If you find a problem:** report missed data and bugs as an [issue](https://github.com/Timu-code/hahoe/issues/new/choose), in English or Korean.\
  Report security problems [in private](docs/en/SECURITY.md).
- **To change something yourself:** [Contributing](docs/en/CONTRIBUTING.md), [Training the detection model](docs/en/training.md)

## License

The code is under the [MIT](LICENSE) license.\
The licenses of the detection models (Apache-2.0) and libraries are in the [NOTICE](NOTICE).\
ChatGPT, Claude and Gemini are trademarks of their owners.\
Hahoe is a personal project and is not affiliated with these companies.
