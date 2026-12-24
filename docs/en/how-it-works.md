# How it works

[한국어](../how-it-works.md) · English

Hahoe finds personal data, masks it with placeholders, and puts the original values back in the AI's answer.\
All three steps happen in the browser, and the original values stay in the mapping on your device.

| Step | Text | In English |
|---|---|---|
| Original | 김철수 고객님(010-1234-5678)께서 환불을 요청하셨습니다. | Customer Kim Cheolsu (010-1234-5678) asked for a refund. |
| Masked | [이름1] 고객님([전화1])께서 환불을 요청하셨습니다. | Customer [Name1] ([Phone1]) asked for a refund. |
| AI answer | [이름1]이 환불을 요청했습니다. 연락처는 [전화1]입니다. | [Name1] asked for a refund. The number is [Phone1]. |
| Restored | 김철수**가** 환불을 요청했습니다. 연락처는 010-1234-5678입니다. | Kim Cheolsu asked for a refund. The number is 010-1234-5678. |

## Finding

Three finders work together.

- **Rules:** regular expressions find values with a fixed shape, such as phone, resident registration and card numbers and API keys.\
  Checksums, or cue words that have to be nearby, filter them once more. [Adding rules](rules.md) says how to write one.
- **Detection model:** values that need context, such as names and addresses, are found by a 14.7 MB [Korean NER model](https://huggingface.co/Timu-code/hahoe-ko-pii-ner).\
  It runs in the browser on ONNX Runtime.\
  While it loads, or when it is turned off in the settings, personal data is found by the rules alone, so names and addresses are missed.\
  A warning shows while it loads.
- **Words to always mask:** words you enter in the settings, such as the names of projects or client companies, are always masked.

When several find the same place one is kept: words to always mask first, then rules, then the model.\
If it covers only part of a longer value, such as `마포` in an address, the rest of that value is masked too.\
Within one finder the higher score is kept, then the longer value.\
A value that was found is then masked everywhere else in the text too, except for single characters and values inside a longer word.

<details>
<summary><b>What it finds</b>: names, contacts, ID numbers, financial data, accounts and API keys</summary>

| Group | Masked by default |
|---|---|
| Person | Name, date of birth, blood type, religion |
| Contact | Phone number, email, address, postal code, personal links |
| ID numbers | Resident and foreigner registration, passport, driver's license, vehicle and business registration numbers |
| Financial | Card number, expiry date and CVC, account number |
| Accounts | User ID, password, API key or token, membership number, IP address |

- Departments, job titles, majors, organizations, places, dates, times and quantities are not masked by default.\
  Turn on any of these kinds if you need them.
- The conditions for finding each kind of number are in the `note` fields of [rules.json](../../packages/ko/src/rules.json) (in Korean).

</details>

## Masking

- **Shape:** the kind and a number, like `[이름1]` ("name 1").\
  Each kind is numbered in order of appearance, and numbers already in the text are skipped.
- **Same value, same placeholder:** a name that appears many times is always `[이름1]`, so the AI knows it is the same person.
- **Masking a part:** if you choose so in the settings, an address stays visible down to the city, county or district, and a date of birth keeps the year.\
  With `서울 마포구 [주소1]` or `1990년 [생년월일1]` the AI can still suit its answer to the area or the age.
- **Made-up values:** if you choose so in the settings, names, phone numbers and email addresses are replaced with fake values instead of placeholders.\
  With values like `김도윤`, `010-0000-1237` and `mail1@example.com`, the AI can write letters and documents more naturally.\
  The fake name is picked so that its last syllable suits the same particles as the original, and names already in the text are not used.\
  Names not written in Hangul are masked with placeholders.
- **Files:** DOCX, HWPX and text files are saved as masked copies that keep their layout.\
  Form values that the body text does not show, such as choices and help texts, are added at the end of the text under "양식 항목" (form items).\
  Personal data in them is masked too.\
  Places out of sight are emptied or removed: properties, comments, tracked changes, the preview of the first page and alt text.\
  Pictures and embedded objects inside a document are not masked and stay as they are.
- **Pictures and PDFs:** their text is read, the personal data is painted over, and the placeholder is written on top.\
  The reading happens on your device too.\
  It can misread, so the demo shows the painted page before it saves, and you can paint over anything missed by dragging.\
  A masked PDF is made anew with each page as a picture, so none of the original text is left in it.\
  The masked text is laid in unseen, so an AI can read it.\
  The comments, attached files and properties of the original are left out.\
  The extension uploads such a copy even of a PDF in which it found nothing to mask.
- **File names:** personal data in a file name is found and masked too. `김민수_상담.docx` → `[이름1]_상담 (가림).docx`

## Restoring

- **Particles:** a Korean particle depends on whether the word before it ends in a consonant.\
  The particle right after a placeholder is corrected for the original value.\
  `[이름1]이` → 김철수**가**, `[이메일1]로` → minjun.kim@example.com**으로**
- **Rewritten placeholders:** `[이름 1]`, or `[NAME1]` in English, is still recognized.
- **Rewritten fake names:** a name is still recognized when the AI writes only the given name, as in "도윤 씨", or only the surname, as in "김 고객님".\
  If the fake names of two people overlap and it is unclear who is meant, the name is left as it is and Hahoe says so.\
  A name the AI turned into an English name or a nickname cannot be restored.\
  A real person who has exactly the same name as a fake one cannot be told apart.
- **Files the AI made:** DOCX, XLSX, PPTX, HWPX, OpenDocument and text files are restored too.
- **Sites that read the clipboard:** on a site you allowed to read the clipboard, the extension does not restore what you copy, and says so.\
  This is because such a site could read the original values from the clipboard.

## The mapping

The mapping is the table that links placeholders to original values.\
It never leaves your device, but it is not encrypted either.\
While it is open, anyone who uses the browser on the same device can see it.

| Where | Kept in | Gone when |
|---|---|---|
| Demo | The tab's memory | The tab is closed or reloaded |
| Installed app | The app's memory | The app is closed or its page is opened again |
| Installed app with "keep the mapping" (대응표 유지) on | Session storage | The app window is closed |
| Extension | The browser's memory | The browser is closed or the extension is updated |
| Windows program | The program's memory | The program is ended. Closing only the window does not clear the mapping |

Restore the answers before it is gone.\
To restore them on another day or device, "export" (내보내기) the mapping to a file locked with a password.\
The file is locked on this device before it is saved (PBKDF2-SHA256 with 600,000 rounds, AES-GCM 256-bit), and "import" (가져오기) opens it only with the same password.\
If the password is lost, nobody can open the file.\
Imported values are added to the current mapping; if the same placeholder points to another value, Hahoe first asks whether to clear the current mapping.

The [privacy policy](https://timu-code.github.io/hahoe/privacy.html) (in Korean) says in detail what text is handled and where it is kept.

<details>
<summary><b>Format</b>: kinds and numbers instead of placeholders</summary>

```
{ format: "hahoe-mapping", version: 1, entries: [{ type, n, original, shown? }] }
```

- The language pack's `label()` gives the name used in a placeholder.\
  Restoring accepts every name that `labels()` gives, ignoring case.\
  That is why the Korean pack takes both `[이름1]` and `[NAME1]`.
- `MaskSession.fromMapping()` also reads the `{ tag, original, type }` arrays saved before 0.6.
- The part left visible when masking a part is decided by the language pack's `visiblePart()` (`packages/ko/src/partial.ts`).
- Fake values are picked by the language pack's `standInsFor()` and found by `standInFinder()` (`packages/ko/src/stand-ins.ts`).\
  They are kept in the `shown` field of a mapping entry.

</details>
