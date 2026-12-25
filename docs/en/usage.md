# User guide

[한국어](../usage.md) · English

You only need the part for where you use it. The screens are in Korean for now, so buttons are named in Korean here.

- ChatGPT, Claude, Gemini in the browser: [Chrome extension](#chrome-extension)
- ChatGPT and Claude desktop apps, Slack, WhatsApp: [Windows program](#windows-program)
- Phones, other AI services: [Demo](#demo)

Hahoe replaces personal data with words such as `[이름1]` ([Name1]), called placeholders, and writes down what it replaced in a table, the **mapping**.\
It uses this table to put the original values back into the answer. The mapping never leaves your device.

## Chrome extension

1. Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg). It also works in Edge. Reload any AI site you already have open.
2. Paste into the input box as usual. 김철수 (Kim Cheolsu) goes in as `[이름1]`.\
   Check that nothing was missed, then send it.
3. Copy the answer. In the copied text `[이름1]` is 김철수 again.\
   On the page it stays `[이름1]`, and hovering over it shows 김철수.

If a message you typed has personal data in it, the extension asks before sending whether to mask it.

<img src="../assets/usage/send.png" alt="The window that asks before sending. It shows the unmasked name and phone number in yellow, with buttons to edit, to send as it is, and to mask and send" width="640">

The Hahoe icon to the right of the address bar opens the side panel.\
If you do not see the icon, it is under the puzzle-piece button.\
This is where you see the mapping, change the settings, and turn `[이름1]` back into 김철수 in files the AI made.

**When you close the browser or the extension is updated, the mapping is gone, and answers you got before that can no longer be restored.**\
To restore them later, [save the mapping](#saving-the-mapping).

### Uploading files

When you upload a file, a masked copy goes up in its place. Some kinds cannot be masked, so look at the table first.\
Personal data in the file name is masked too.

| File | What is uploaded |
|---|---|
| DOCX, HWPX, text files | A copy with only the personal data masked and the formatting kept. Pictures inside a document stay unmasked |
| PNG, JPG, WebP, BMP | The picture with the personal data painted over |
| PDF | A PDF with each page turned into a picture and the personal data painted over |
| Excel, DOC, GIF, HWP and others | **They cannot be masked, so the original is uploaded as it is.** Hahoe tells you when that happens |

| Original | Uploaded copy |
|---|---|
| <img src="../assets/usage/slip.png" alt="A picture of a refund form in Korean with a made-up name, contact, address and bank account" width="400"> | <img src="../assets/usage/slip-masked.png" alt="The same form with the four values painted over and placeholders written there" width="400"> |

- To mask an Excel file, save it as CSV and upload that. Save a DOC file as DOCX.\
  HWP is the older format of Hancom Office, a Korean office suite. Save such a file as HWPX, the newer one.
- A PDF of more than 40 pages, or any file it can mask over 50 MB, is not uploaded, and Hahoe tells you so.
- Text in pictures and PDFs can be misread and so missed.\
  Turn on "넣거나 올리기 전에 가린 글 보기" (show the masked text before pasting or uploading) in the settings to check it before it is uploaded.

## Windows program

Use it outside the browser, such as in the ChatGPT and Claude desktop apps, Slack or WhatsApp.\
It can also mask what you send to a person rather than an AI.

1. Install it with [one command](../../README.en.md#windows-program). The same command updates and removes it.
2. Copy the text you want to send, and press **Ctrl+Alt+V** in the input box. The masked text is pasted.\
   A plain Ctrl+V pastes the text unmasked.
3. Copy the answer and press **Ctrl+Alt+C**. The copied text is restored. Now paste it where you need it.

- Fix what was missed or masked by mistake in the program's window.\
  Copy the text again in that window, and paste it with Ctrl+V.
- The shortcuts keep working when you close the window.\
  To end the program, right-click the Hahoe icon at the right end of the taskbar and choose "끝내기" (quit).
- When the program ends, the mapping is gone. To restore answers later, [save the mapping](#saving-the-mapping).
- The program has no code signature, so Windows or an antivirus may block it.\
  The installer then installs nothing and tells you why. Use the demo in that case.

## Demo

The [demo](https://timu-code.github.io/hahoe/) is a web page you use without installing anything. To try it with made-up text first, press "예시" (example).

1. Paste text and press "가리기" (mask), or open a file.\
   Check the masked text: click anything that was masked by mistake to unmask it, and select anything that was missed to mask it.
2. Copy the masked text and paste it into the AI chat. For a file, save the masked copy and upload that.
3. Paste the AI's answer into the demo, and copy the restored answer.

- When you close or reload the tab, the mapping is gone. To restore answers later, [save the mapping](#saving-the-mapping).
- On a phone you can install it as an app. On Android, press the install button (앱 설치) at the top of the page.\
  On an iPhone, choose "Add to Home Screen" from the share menu in Safari.
- When you switch to the AI app, the phone may close Hahoe, and the mapping is gone with it.\
  To prevent this, turn on "앱을 오가도 대응표 유지" (keep the mapping when switching apps) below the mapping in the installed app.
- On Android you can also choose Hahoe in the share menu of another app to mask or restore text right away.

## Saving the mapping

"내보내기" (export) in the mapping saves it as a password-protected file.\
When you want to restore an answer, open that file with "가져오기" (import).\
If you forget the password, the file cannot be opened.

## What is masked

| Group | Masked by default |
|---|---|
| Person | Name, date of birth, blood type, religion |
| Contact | Phone number, email, address, postal code, links that show who someone is |
| ID numbers | Resident and foreigner registration numbers (Korea's national IDs), and passport, driver's license, vehicle and business registration numbers |
| Money | Card number, expiry date and CVC, bank account number |
| Accounts | User ID, password, member number, IP address, API keys and tokens |

Names of companies and organizations, departments, positions, places and dates are masked only if you turn them on in the settings.\
You can also turn off kinds you do not want masked.

- **Words always masked:** list the names of projects or business partners, and they are masked as `[비공개1]` ([Private1]).
- **Masking only a part:** keeps the city, county or district of an address and the year of a birth date, and masks the rest.
- **Made-up values:** replaces names, phone numbers and emails with made-up ones instead of placeholders, such as 김도윤 (Kim Doyun) instead of `[이름1]`.

## Good to know

- **Check it yourself before you send.**\
  Names in Latin letters, and birth dates written without a word such as "birthday", are easily missed.\
  A common word is sometimes taken for a name and masked.
- **A restored text has the real personal data in it.**\
  If the clipboard history of Windows is on (Win+V shows it), it also keeps what you copied in the extension or the demo.
- **Temporary chats and opting out of training do not keep your text from the AI company's servers.**\
  That is why it is masked before you send it.
