# How it works

[한국어](../how-it-works.md) · English

Hahoe finds personal data, masks it with placeholders such as `[이름1]` ([Name1]), and puts the original values back in the AI's answer.\
All of it happens on your device, and the original values stay in the [mapping](#the-mapping) on that device.

## Finding

Three finders work together.

- **Rules:** regular expressions find values with a fixed shape, such as phone numbers, card numbers, API keys and resident registration numbers, the national ID numbers of Korea.\
  Checksums, or cue words that have to be nearby, filter them once more.
- **Detection model:** values that need context, such as names and addresses, are found by a 14.7 MB [Korean NER model](https://huggingface.co/Timu-code/hahoe-ko-pii-ner).\
  While it loads, or when it is turned off in the settings, only the rules search. Most names and addresses are then missed, and Hahoe says so.
- **Words always masked:** words you enter in the settings, such as the names of projects or clients, are always masked.

When several find the same place, one is kept: words always masked first, then rules, then the model.\
Within one finder, the higher score is kept, then the longer value.\
If the one that is kept covers only part of a longer value, such as `마포` (Mapo) in an address, the rest of that value is masked too.\
A value that was found is then masked everywhere else in the text too. Values of a single character, and values that are inside a longer word, are skipped.

### What it finds

| Group | Masked by default |
|---|---|
| Person | Name, date of birth, blood type, religion |
| Contact | Phone number, email, address, postal code, personal links |
| ID numbers | Resident and foreigner registration, passport, driver's license, vehicle and business registration numbers |
| Financial | Card number, expiry date and CVC, account number |
| Accounts | User ID, password, API key or token, membership number, IP address |

Departments, job titles, majors, organizations, places, dates, times and quantities are not masked by default. Turn on the ones you need in the settings.\
The conditions for finding each kind of number are in the `note` fields of [rules.json](../../packages/ko/src/rules.json) (in Korean).

## Masking

- **Placeholders:** written as the name of the kind and a number, like `[이름1]`.\
  Each kind is numbered in order of appearance, and numbers already in the text are skipped.
- **Same value, same placeholder:** a name that appears many times is always `[이름1]`, so the AI knows it is the same person.
- **Masking only a part:** if you choose so in the settings, the area and the year of birth stay, as in `서울 마포구 [주소1]` (Mapo-gu, Seoul) and `1990년 [생년월일1]` (born in 1990).\
  The AI can then still tailor its answer to the area or the age.
- **Made-up values:** if you choose so in the settings, names, phone numbers and emails are replaced with made-up values.\
  With values like `김도윤` (Kim Doyun), `010-0000-1237` and `mail1@example.com`, the AI can write letters and documents more naturally.\
  The made-up name is picked so that it ends in a consonant or a vowel just as the original does, and names already in the text are not used.\
  Names not written in Hangul, the Korean alphabet, are masked with placeholders.

### Files

- **DOCX, text, HWPX:** Hahoe makes a copy that keeps the layout, with only the personal data turned into placeholders.\
  HWPX is the document format of Hancom Office, a Korean office suite.\
  Values that the body does not show, such as the choices and help texts of a form, are listed at the end of the text under "양식 항목" (form items) and masked too.\
  Hidden content, such as properties, comments, tracked changes, the preview of the first page and alt text, is emptied or removed.\
  Pictures and embedded objects in a document are not masked and are left unchanged.
- **Pictures:** Hahoe reads the text, and makes a copy with the personal data painted over and the placeholder written on top.\
  The reading happens on your device too.
- **PDF:** a new PDF is made with each page as a painted picture, so none of the original text is left in it.\
  The masked text is included invisibly, so that an AI can read it. The comments, attached files and properties of the original are left out.
- **File names:** personal data in a file name is masked too. `김민수_상담.docx` → `[이름1]_상담 (가림).docx`\
  (상담 means "consultation" and 가림 "masked".)

## Restoring

- **Particles:** a Korean particle, a short ending attached to a noun, changes with the last sound of the noun.\
  The particle right after a placeholder is corrected for the original value.\
  `[이름1]이` → 김철수**가** (the subject), `[이메일1]로` → minjun.kim@example.com**으로** ("to")
- **Rewritten placeholders:** `[이름 1]` with a space, or `[NAME1]` in English, is still recognized.
- **Rewritten made-up names:** a name is still recognized when the AI writes only the given name, as in "도윤 씨" (Mr. or Ms. Doyun), or only the surname, as in "김 고객님" (customer Kim).\
  If the made-up names of two people overlap and it is unclear who is meant, the made-up name is left as it is, and Hahoe says so.\
  A name the AI turned into an English name or a nickname cannot be restored, and a real person with the same name as a made-up one cannot be told apart.
- **Files the AI made:** DOCX, XLSX, PPTX, HWPX, OpenDocument and text files are restored too.
- **Sites that read the clipboard:** on a site you allowed to read the clipboard, the extension does not restore what you copy, and says so.\
  This is because such a site could read the original values from the clipboard.

## The mapping

The mapping is the table that ties placeholders to original values. It is never sent off this device, but it is not encrypted either.\
While it is open, anyone who uses the browser on the same device can see it.

| Where | Kept in | Gone when |
|---|---|---|
| Demo | The tab's memory | The tab is closed or reloaded |
| Installed app | The app's memory | The app is closed or its page is opened again |
| Installed app with "대응표 유지" (keep the mapping) on | Session storage | The app window is closed |
| Extension | The browser's memory | The browser is closed or the extension is updated |
| Windows program | The program's memory | You quit the program. It stays when you only close the window |

Restore the answers before it is gone, or put it in a password-protected file with "내보내기" (export).\
The file is locked on this device with PBKDF2-SHA256 (600,000 rounds) and AES-GCM (256-bit) before it is saved.\
"가져오기" (import) opens it only with the same password. If you forget the password, nobody can open it.\
Imported values are added to the current mapping. If the same placeholder points to another value, Hahoe first asks whether to clear the current mapping.

The [privacy policy](https://timu-code.github.io/hahoe/privacy.html) (in Korean) says in detail what text is handled and where it is kept, and [Architecture](architecture.md#format-of-the-mapping) describes the format.
