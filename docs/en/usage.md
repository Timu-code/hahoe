# User guide

[한국어](../usage.md) · English

Hahoe replaces personal data with words such as `[NAME1]`, called placeholders, and writes down what it replaced in a table, the **mapping**.\
It uses this table to put the original values back into the answer.\
The mapping never leaves your device, and it is [gone](#the-mapping) when you close the browser or quit the program.

You only need the part for where you use it.

- ChatGPT, Claude, Gemini in the browser: [Chrome extension](#chrome-extension)
- Anywhere you paste on Windows (ChatGPT app, Slack, email, etc.): [Windows program](#windows-program)
- On a phone, with any other AI service, or without installing: [Demo](#demo)

## Chrome extension

1. Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg). It also works in Edge. Reload any AI site you already have open.
2. Paste into the input box as usual. Emily Carter goes in as `[NAME1]`. Check that nothing was missed, then send it.
3. Copy the answer: use the site's copy button, or select the text and copy it.\
   In the copied text `[NAME1]` is Emily Carter again.\
   On the page it stays `[NAME1]`, and hovering over it shows Emily Carter.\
   If you allowed the site to read the clipboard, the copied text stays masked.\
   Paste it under "AI answer" in the side panel to restore it.

### Check before sending

If there is unmasked personal data in the input box, the extension asks before sending whether to mask it.\
It also asks first when the detection model is not ready and names and addresses could not be checked.

<img src="../assets/usage/send.en.png" alt="The window that asks before sending. It shows the unmasked name and phone number in yellow, with buttons to edit, to send unmasked, and to mask and send" width="640">

### Uploading files

When you upload a DOCX, PDF, HWPX, picture or text file, a masked copy is uploaded in its place.\
Personal data in the file name is masked too.

**Other files, such as Excel, DOC, GIF and HWP, cannot be masked, so the original is uploaded as it is.**\
Hahoe tells you but does not stop it. Save Excel as CSV, DOC as DOCX and HWP as HWPX, and those can be masked.\
HWP is the older format of Hancom Office, a Korean office suite, and HWPX is the newer one.

| File | The copy that is uploaded |
|---|---|
| DOCX, HWPX, text files | A file with only the personal data masked and the formatting kept. Pictures, charts and attached files inside a document stay unmasked |
| PNG, JPG, WebP, BMP | The picture with the personal data painted over |
| PDF | A PDF with each page turned into a picture and the personal data painted over |

| Original | Uploaded copy |
|---|---|
| <img src="../assets/usage/slip.en.png" alt="A picture of a refund request with a made-up name, phone number, address and email address" width="400"> | <img src="../assets/usage/slip-masked.en.png" alt="The same form with the four values painted over and placeholders written there" width="400"> |

- If a PDF has more than 40 pages, or a file to mask is larger than 50 MB, it is not uploaded and Hahoe tells you.
- Text in pictures and PDFs can be misread and so missed.\
  Turn on "Show me the masked text before it is pasted or uploaded" in the settings to see the result first.

### Side panel

The Hahoe icon to the right of the address bar opens it. If you do not see the icon, it is under the puzzle-piece button.\
This is where you see the mapping, change the settings, and turn `[NAME1]` back into Emily Carter in files the AI made.

## Windows program

Use it in any program you can paste text into, for example the ChatGPT and Claude apps, Slack, WhatsApp and email.\
It can also mask what you send to a person rather than an AI.

1. Install it with [one command](../../README.en.md#windows-program). Use the same command to update or remove it.
2. Copy the text you want to send, and press **Ctrl+Alt+V** in the input box. The masked text is pasted.\
   A plain Ctrl+V pastes the text unmasked.\
   Masking an English text for the first time takes a little longer, because the detection model for English (18 MB) is downloaded.\
   If the download fails, nothing is pasted the first time and a notice says why.\
   After that the text is pasted with a warning that names and addresses may have been missed.
3. Copy the answer with Ctrl+C, then press **Ctrl+Alt+C**. The copied text is restored. Now paste it where you need it.

- **If something was missed or masked by mistake:** fix it in the program's window.\
  Copy the text again in that window, and paste it with Ctrl+V.
- **To quit:** the shortcuts keep working when you close the window.\
  To end the program, right-click the Hahoe icon at the right end of the taskbar and choose "Quit".
- **If the installation is blocked:** Windows or an antivirus may block the program, as it is not signed with a certificate.\
  Use the demo in that case.

## Demo

The [demo](https://hahoe.timu.kr/) is a web page you use without installing anything.\
The first time you open it, an example with made-up values shows how a text is masked and an answer restored.\
To see it again, press "Try an example".

1. Paste text under "Your text", or open a file with "Open file". It is masked right away.\
   On a computer you can press Ctrl+V anywhere on the page, without clicking the box first. You can paste the AI's answer the same way.\
   Check the masked text: click anything that was masked by mistake to unmask it, and select anything that was missed to mask it.
2. Copy the masked text and paste it into the AI chat. For a file, save the masked copy and upload that.\
   Do not close or reload the demo tab until you have restored the answer.
3. Paste the AI's answer under "AI answer" in the demo. It is restored right away. Copy the restored answer.\
   To go on with another text, press "Next text", which appears once you have copied.

### On a phone

- **Install it as an app:** on Android, press "Install app" at the top of the page.\
  On an iPhone, choose "Add to Home Screen" from the share menu in Safari.
- **Keep the mapping:** when you switch to the AI app, the phone may close Hahoe, and the mapping is gone with it.\
  To prevent this, turn on "Keep the mapping while I switch apps".\
  You find it below the mapping in the installed app.
- **Use the buttons:** in the installed app, "Paste" inserts the text you copied, and "Share" passes the masked text to an AI app.

## The mapping

**Once the mapping is gone, answers you got before that can no longer be restored, unless you saved it.**

| Where you use it | When the mapping is gone |
|---|---|
| Chrome extension | When you close the browser or the extension is updated |
| Windows program | When you quit the program. Closing only the window keeps it |
| Demo | When you close or reload the tab |

"Start over" clears the mapping in all three.\
To restore answers later, save the mapping as a password-protected file with "Export".\
When you want to restore an answer, open that file with "Import".\
If you forget the password, the file cannot be opened.

## What is masked

| Group | Masked by default |
|---|---|
| Person | Name, date of birth, blood type, religion |
| Contact | Phone number, email, address, postal code, links that show who someone is |
| ID and registration numbers | National ID numbers such as US Social Security, UK National Insurance and Korean resident and foreigner registration numbers, i-PIN (Korea's online ID number), passport and driver's license numbers, license plates, Korean business registration numbers |
| Money | Card number, expiry date and CVC, bank account number |
| Accounts | User ID, password, member number, IP address, API keys and tokens |

### What you can change in the settings

- **What to mask:** names of companies and organizations, departments, positions, majors, places, dates, times and quantities are masked only if you turn them on.\
  You can turn off kinds you do not want masked.
- **Words always masked:** list the names of projects or business partners, and they are masked as `[PRIVATE1]`.
- **Masking only a part:** keeps the city and state of an address and only the year of a birth date, and masks the rest.
- **Language:** the same as your browser or Windows at first. You can choose English or Korean.\
  Hahoe finds personal data in both languages, whichever you choose.
- **Made-up values:** replaces names, phone numbers and emails with made-up ones instead of placeholders, such as Arden Whitlock instead of `[NAME1]`.

## Good to know

- **Check it yourself before you send.**\
  Birth dates without a word such as "birthday" are easily missed, and so are customer numbers without a label.\
  Lowercase names that are also words, such as `mark`, can be missed too.\
  A common word is sometimes taken for a name and masked.
- **Restored text has the real personal data in it.**\
  If Windows clipboard history (Win+V) is on, it also keeps what you copy from the extension or the demo.
- **Temporary chats and opting out of training do not keep your text from the AI company's servers.**\
  That is why it is masked before you send it.
