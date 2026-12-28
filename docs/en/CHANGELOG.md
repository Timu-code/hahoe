# Changelog

[한국어](../../CHANGELOG.md) · English

What changed in each version, one line for each change.\
The details and the evaluation numbers are in the release notes that each version links to. Those before 0.7.1 are in Korean only.

## [0.7.2](https://github.com/Timu-code/hahoe/releases/tag/v0.7.2) (2026-12-29)

- **Names masked only in part:** Hahoe sometimes mistook the last syllable of a name for a title or a particle (a short Korean ending) and left it in the text, as in `이태양` (Lee Taeyang) with only `이태` masked.\
  This now happens far less often.
- **The same person's name:** If Hahoe finds only part of a name in one place but the full name elsewhere in the same text, it now masks the full name in both, with the same placeholder.
- **Saving a masked file:** Even if you change which kinds of personal data or which values to mask while a file is being saved, the original values still come back in the AI's answer about that file.
- **Painting over parts of a PDF yourself:** If you paint over something, or undo it, before the next page appears, the edit applies to the page still on screen.
- **Email addresses in file names:** For a file saved with made-up values, an email address in the file name is now restored even next to an underscore.
- **Very long gaps in a text:** Tens of thousands of spaces or empty lines after a Korean word such as `비밀번호` (password) or `이름` (name) no longer make Hahoe freeze.
- **First visit to the demo:** Even if one of the files that the demo saves for use without the internet never finishes loading, it opens the detection model and masks names and addresses.
- **Accuracy section of the demo:** When you scroll to the bottom and back up, the rows for places that were missed or masked by mistake no longer look empty.
- **Evaluation scores:** The accuracy was measured again with the model running the same way as in the app.\
  On the KDPII test set, 97.5% of the places with personal data are fully masked, not 97.8%.
- **Pictures and PDFs:** After the demo moves to `hahoe.timu.kr`, the Chrome extension can still download the models that read their text.

## [0.7.1](https://github.com/Timu-code/hahoe/releases/tag/v0.7.1) (2026-12-26)

- **Values that were missed:** Names and numbers are masked even when invisible characters stand between their letters or digits, when Korean syllables are split into single letters, or when the digits are full-width.
- **Names next to symbols:** A name with an emoji or `㈜` (the Korean sign for "Inc.") right beside it is masked too.
- **Made-up values:** Invented names are now rare ones, so they match real people less often.\
  Where a made-up value would be impossible to find again when restoring, a placeholder is used instead.
- **Placeholders you type yourself:** A `[이름1]` ([Name1]) that you write in the text no longer turns into the name of a person who is masked later.
- **Restored text:** A `\` before a value is no longer lost.\
  Korean particles, the endings that change with the sound before them, fit better after names in Latin letters, `.kr` addresses and dates in digits.
- **Restored files:** In HTML, XML and CSV files, and in text files made on Windows, quotes, `&amp;` and line endings come back as they were.
- **Settings files:** Settings files with thousands of words can be imported too.
- **Flying values:** In the demo, when a masked value starts to fly to the mapping, the text it covers no longer shows through.

## [0.7.0](https://github.com/Timu-code/hahoe/releases/tag/v0.7.0) (2026-12-25)

- **Windows program:** Masks and restores with two keyboard shortcuts outside the browser too, for example in the ChatGPT and Claude desktop apps.
- **Pictures and PDFs:** Reads the text on your device and replaces the file with a copy in which the personal data is painted over.
- **Made-up values:** If you choose it in the settings, names, phone numbers and emails are replaced with made-up ones instead of placeholders.
- **Exporting the mapping:** Keep it in a password-protected file, and import it on another day or another device to restore answers.
- **Hidden parts of files:** Personal data that was left outside the main text, such as in the file name, bookmarks and form fields, is masked too.
- **Uploading files with the extension:** In a tab that has not been reloaded, files are blocked too.\
  Two rare cases in which the original could be uploaded are fixed.
- **Placeholder numbers:** After the browser restarts, the extension goes on from the last number instead of starting at 1 again.
- **Bringing back what was cleared:** For 10 seconds you can bring back the text and the mapping cleared with "새로 시작" (start over).
- **Restoring large tables:** Restoring a CSV with 100,000 cells now takes under 1 second instead of 13.
- **Privacy policy:** Now covers the Windows program and the text-reading model that the extension downloads once, on first use.
- **Chrome 119 or later:** The extension needs it to read PDFs. The minimum version was 116.

## [0.6.0](https://github.com/Timu-code/hahoe/releases/tag/v0.6.0) (2026-12-21)

- **New mark and new screens:** The demo and the app put the mapping in the middle.\
  The side panel stacks four steps and opens only the one you are on.
- **Adding what was missed:** If Hahoe misses a word, select it in the text and it is masked right there.
- **Masking only a part:** An address can keep its city, county or district, and a date of birth its year.\
  By default all of it is masked.
- **Dark mode in the extension:** Turn it on or off in the side panel or on the settings page.
- **Editing a sent message:** When you edit a message you already sent on an AI site and send it again, it is checked for personal data too.
- **A tighter check before sending:** If the text could not be checked or has changed in the meantime, it is not simply sent but checked again.
- **Restoring:** Placeholders that were turned into English, such as `[NAME1]`, are restored too, and Hahoe tells you if any could not be restored.
- **Words wrongly masked as names:** Words people use when they ask an AI for something, such as `대괄호` (square brackets), `이모지` (emoji) and `서론` (introduction), are left alone.
- **Masked copies:** The addresses behind email and phone links, which the text does not show, are removed.\
  Hahoe also tells you that it could not mask Word charts.

## [0.5.4](https://github.com/Timu-code/hahoe/releases/tag/v0.5.4) (2026-12-15)

- **API keys and tokens:** Masks keys, tokens and the passwords inside connection URLs that appear in code or settings.\
  Fake keys meant as examples are left alone.
- **Seeing the original value:** On an AI site, hover over a placeholder in an answer or select it to see the original value.
- **Check before sending:** If text you typed on an AI site contains personal data, Hahoe asks before sending whether to send it masked.
- **Privacy policy:** Rewritten in two parts, for the demo and for the extension, and it names the text that reaches a site without being masked.

## [0.5.3](https://github.com/Timu-code/hahoe/releases/tag/v0.5.3) (2026-12-15)

- **Document files:** Takes the text out of DOCX, HWPX and text files, masks it, and saves a masked copy in the same format.\
  HWPX is the format of Hancom Office, a Korean office suite.
- **Restoring files the AI made:** Turns the placeholders in DOCX, XLSX, PPTX, HWPX and text files back into the original values.
- **Masking files in the extension:** Replaces document files you upload to an AI site with masked copies.\
  Pictures and PDFs are uploaded as they are.
- **Privacy policy:** Says that document files, too, are handled only on your device.

## [0.5.2](https://github.com/Timu-code/hahoe/releases/tag/v0.5.2) (2026-12-15)

- **Screens for the phone app:** Installed on a phone, the app opens with its own screens, where masking and restoring are two tabs at the bottom.
- **Buttons at the bottom:** The paste, copy and share buttons are where your thumb reaches.\
  Sharing sends text straight to an AI app.
- **Privacy policy:** Says when the paste button reads the clipboard and which text the share button passes on.

## [0.5.1](https://github.com/Timu-code/hahoe/releases/tag/v0.5.1) (2026-12-13)

- **Keeping the mapping between apps:** If you turn this on in the installed app, the mapping stays even if the app has to load again when you come back from the AI app.
- **No zooming when you tap a field on an iPhone:** The text in the "항상 가릴 말" (words to always mask) field is now 16px.
- **Faster with long texts full of values:** Masking every place with the same value now goes through the text only once.\
  With 480,000 characters it is more than 10 times faster.
- **Restoring AI answers you share:** On Android, share an answer from an AI app to Hahoe, and its original values are put back.

## [0.5.0](https://github.com/Timu-code/hahoe/releases/tag/v0.5.0) (2026-12-12)

- **Masking every place with the same value:** A value found in one place is masked with the same placeholder everywhere else in the text.
- **Installing as an app:** The demo page can be installed as an app on computers and phones.\
  On Android it receives text from the share menu.
- **Turning off the detection model in the demo:** When it is off, only rules are used to mask, and the model is not downloaded.
- **The browser does not remember what you type:** The text boxes of the demo and the extension now have `autocomplete="off"`.
- **A note on clipboard history:** Says that the clipboard history of the operating system may keep a copy of restored text.
- **The notice when searching without the detection model:** Says that "most" names and addresses are missed.

## [0.4.2](https://github.com/Timu-code/hahoe/releases/tag/v0.4.2) (2026-12-11)

- **Faster detection:** The detection model runs on several threads, so searching 10,000 characters takes 2 to 2.5 seconds instead of about 5.
- **Extension settings:** Turn Hahoe on or off for each site, turn off the detection model or the notifications, and export and import the settings as a file.
- **Preview when pasting:** If you turn it on, text you paste into an AI site is shown masked before it goes in.

## [0.4.1](https://github.com/Timu-code/hahoe/releases/tag/v0.4.1) (2026-12-11)

- **Wrongly masked:** Order numbers and commit hashes are left alone even if the model finds them.\
  In the synthetic documents v1, places masked by mistake went down from 11 to 2.

## [0.4.0](https://github.com/Timu-code/hahoe/releases/tag/v0.4.0) (2026-12-10)

- **Detection model:** Replaced with [hahoe-ko-pii-ner](https://huggingface.co/Timu-code/hahoe-ko-pii-ner), trained further on KDPII, a public dataset of Korean dialogues.\
  On the KDPII test set, the share of values that are fully masked rose from 95.5% to 97.8%.
- **Rules:** Find a religion mentioned without a hint such as the word "religion", a date of birth followed by an age, and a user ID before `디엠` (DM) or `비번` (password).
- **Chrome extension:** Contains only the one model it uses.

## [0.3.0](https://github.com/Timu-code/hahoe/releases/tag/v0.3.0) (2026-12-09)

- **Chrome extension:** Masks text you paste into ChatGPT, Claude and Gemini, and restores answers you copy.\
  It has a side panel too.
- **Demo page:** Redesigned. A dark mode and a privacy policy page are new.
- **Repository:** A security policy and issue forms are new.

## [0.2.1](https://github.com/Timu-code/hahoe/releases/tag/v0.2.1) (2026-12-08)

- **Masked text that did not line up:** When it was drawn again while the text was being edited, pieces of personal data could show.\
  This bug had been there since 0.1.0.
- **Placeholders used twice:** If the original text already has a placeholder such as `[이름1]`, its number is no longer used for a new value.\
  This bug had been there since 0.1.0.
- **Also:** Shows a warning until the model is ready, and fixes places where particles were restored wrongly or long texts were slow.

## [0.2.0](https://github.com/Timu-code/hahoe/releases/tag/v0.2.0) (2026-12-08)

- **Rules:** Find more: dates of birth, blood types, religions, card expiry dates, passwords, user IDs and others.
- **Wrongly masked:** Values that the model finds are ignored if their form does not fit the kind it named.
- **Default settings:** College majors are not masked by default.
- **Evaluation:** Measured with the public dataset KDPII and the synthetic documents v1.\
  On the KDPII test set, the share of values that are fully masked rose from 80.2% to 95.5%.

## [0.1.0](https://github.com/Timu-code/hahoe/releases/tag/v0.1.0) (2026-12-07)

- **First version:** The demo page masks Korean personal data inside the browser and puts the original values back into the AI's answer.
- **Detection:** Combines rules, a Korean NER model for personal data and a list of words that you add yourself.
- **Offline:** Once opened, it also opens without the internet.
