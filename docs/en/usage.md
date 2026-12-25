# User guide

[한국어](../usage.md) · English

Pick the one that fits where you use AI. All three find, mask and restore in the same way.\
The screens are in Korean for now, so button names are given in Korean here.

| Where you use AI | What to pick |
|---|---|
| ChatGPT, Claude, Gemini on the web | [Chrome extension](#chrome-extension) |
| ChatGPT and Claude desktop apps, Slack, WhatsApp | [Windows program](#windows-program) |
| Phones, other AI services | [Demo and app](#demo-and-app) |

## Chrome extension

Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) (Chrome 119 or later). Edge can install it from the same page.\
Reload AI tabs that were open before an install or update. Until then the extension blocks pasting and uploading files in them.

### Text

1. Paste into the input box of the AI site as usual. Personal data goes in as placeholders such as `[이름1]` ([Name1]).
2. Copy the answer. It goes into the clipboard with the original values in place of the placeholders.

If a message you typed has personal data in it, the extension asks before sending whether to mask it.

<img src="../assets/usage/send.png" alt="The window that asks before sending. It shows the unmasked name and phone number in yellow, with buttons to edit, to send as it is, and to mask and send" width="640">

- Hover over or select a placeholder in an answer to see the original value in a bubble.
- If you have allowed the site to read the clipboard, copying does not restore the answer. Restore it in the side panel instead.

### Files

When you upload a file, a masked copy goes up in its place. Personal data in the file name is masked too.

| File | What is uploaded |
|---|---|
| DOCX, text, HWPX | A masked copy with its layout kept. Pictures inside a document cannot be masked |
| PNG, JPG, WebP, BMP | The picture with personal data painted over and placeholders written there |
| PDF | A PDF made again with each page as a picture. Up to 40 pages |
| GIF, HWP and others | Cannot be masked, so the original goes up as it is, and Hahoe tells you so |

- Files it can mask are masked up to 50 MB. If such a file is larger or damaged, it is not uploaded, and Hahoe tells you why.
- An old Word file (DOC) can be masked once it is saved as DOCX in Word.\
  HWPX and the older HWP are the document formats of Hancom Office, a Korean office suite.\
  An HWP file can be masked once it is saved as HWPX in Hancom Office.
- The first time you upload a picture or PDF, the models that read text in pictures, about 15 MB, are downloaded once from the demo site.
- Text can be misread, so check that no personal data is left in the picture or PDF you uploaded.

### Side panel

The Hahoe icon in the toolbar opens it. This is where you mask text by hand, restore files the AI made, and change the settings.

## Windows program

Use it when you send text in an app outside the browser, such as the ChatGPT and Claude desktop apps, Slack or WhatsApp.\
Everything it needs is inside, including the detection model, so it also works offline.

| Shortcut | What it does |
|---|---|
| Ctrl+Alt+V | Pastes the text you copied with its personal data masked, then puts the clipboard back as it was |
| Ctrl+Alt+C | Restores the AI answer you copied and puts it back on the clipboard |

- A plain Ctrl+V still pastes the original text.
- The window shows the text you just pasted and the mapping. Drag over a word that was missed to select it, click a value that was masked by mistake to unmask it, and then copy the text again.
- Under "직접 가리기" (mask by hand) you open text and files and mask them as in the demo.
- When you close the window, the program stays in the system tray and waits for its shortcuts. To end it, use the menu of its tray icon.
- In the settings you can change the shortcuts and the notices, and have the program start with Windows.

### Install, update, remove

It needs 64-bit Windows 10 (1809) or later and Microsoft Edge WebView2, but no administrator rights.\
Open PowerShell from the Start menu, paste this command and press Enter to open a menu with all three.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

The program has no code signature, so Windows or an antivirus may block it. The installer then installs nothing and tells you why.

## Demo and app

The [demo](https://timu-code.github.io/hahoe/) opens without installing anything. The first visit downloads about 17 MB, and after that it works offline.

1. Paste text or open a file, and check the masked text. Click a value to unmask or mask it again, and select anything that was missed to add it.
2. Copy the masked text and paste it into the AI chat. For a file, save the masked copy and upload that.
3. Paste the AI's answer and copy the restored one. Open a file the AI made with "파일 되돌리기" (restore a file).

Before you save a picture or PDF, the page shows you the painted result. Drag over anything that was missed to paint it too.

| Original | Masked copy |
|---|---|
| <img src="../assets/usage/slip.png" alt="A picture of a refund form in Korean with a made-up name, contact, address and bank account" width="400"> | <img src="../assets/usage/slip-masked.png" alt="The same form with the four values painted over and placeholders written there" width="400"> |

PDFs open up to 200 pages. The first time you open a picture or PDF, the models that read text in pictures are downloaded, about 15 MB more.

### Installing it as an app

- Chrome, Edge: press the install button (앱 설치) at the top of the page.
- iPhone, iPad: choose Add to Home Screen from the share menu in Safari.
- Android: the installed app shows up in the share menu. It masks text shared from other apps and restores answers shared from AI apps.

To keep the mapping while you switch between apps on a phone, turn on "앱을 오가도 대응표 유지" (keep the mapping when switching apps) in the app's mapping.

## Settings

| Setting | What it does |
|---|---|
| Kinds to mask | Chooses for each kind, such as names or phone numbers, whether it is masked |
| Words always masked | Masks words you list, such as a project or a client, as `[비공개1]` ([Private1]) |
| Masking only a part | Leaves the city, county or district of an address and the year of a birth date as they are, and masks the rest |
| Made-up values | Puts made-up values such as 김도윤 (Kim Doyun) in place of names, phone numbers and emails, instead of placeholders |
| Detection model | When it is off, only the rules search, and most names and addresses are missed |

In the extension you can also choose the sites it works on, and have it show you the masked result before it is pasted or uploaded.

## The mapping

This is the table that ties each placeholder to its original value. An answer can be restored only while the table is still there.

- It is gone when you close the tab of the demo, close the browser for the extension, or end the Windows program.
- To restore on another day or another device, use "내보내기" (export) to put it in a password-protected file, and "가져오기" (import) to open that file.\
  If you forget the password, nobody can open it.
- "새로 시작" (start over) clears the text and the mapping. For 10 seconds you can get them back with "지운 것 되살리기" (bring back what was cleared).

Where it is kept and when it is deleted are described in [How it works](how-it-works.md#the-mapping).

## Good to know

- **Check before you send.** Names in Latin letters and birth dates without a cue are easily missed, and a common word is sometimes masked as a name.\
  In pictures, more is missed in small print, handwriting and tilted photos.
- **The original values go into the clipboard.** That is what happens when you copy a restored text.\
  If the clipboard history of Windows (Win+V) or its sync is on, the system keeps a copy or sends it to your other devices.\
  Text that the Windows program puts on the clipboard is left out of both.
- **Use it together with the AI service's own settings.** Opting out of training, temporary chats and deleting a chat take over after your text has reached the server.\
  Whichever setting you choose, what you send still goes to the server, and may be kept for safety checks or legal reasons.\
  What Hahoe masked is only a placeholder there, even if the chat is kept or leaks.
