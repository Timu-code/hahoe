# Security policy

[한국어](../../SECURITY.md) · English

Hahoe is built so that the original text and the mapping are never sent off your device.\
Please report anything that breaks this in private, not as a public issue.

## How to report

Use the [private report form](https://github.com/Timu-code/hahoe/security/advisories/new). You can also open it with **Report a vulnerability** in the repository's **Security** tab.\
It uses GitHub's [private vulnerability reporting](https://docs.github.com/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability), and only you and the maintainer can see it.

Leave out real personal data, and describe how to reproduce the problem with made-up values.\
One person maintains this project, so an answer may take a while.

## Supported versions

Only the [demo page](https://timu-code.github.io/hahoe/), the latest release and the latest version of the Chrome extension get fixes.

## What counts as a security problem

[How it works](how-it-works.md#the-mapping) says where the original text and the mapping are kept.

### Everywhere

- Hahoe sends the original text or the mapping off the device.
- The mapping or the original text is written to disk. These three do not count, as the user chose them:
  - a password-protected file saved with "내보내기" (export)
  - words always masked, when they are set to be saved on this device
  - session storage, when "앱을 오가도 대응표 유지" (keep the mapping when switching apps) is on in the installed app
- An exported mapping file can be opened without its password.

### Demo page and installed app

- The masked text goes to another site, or the page's CSP can be bypassed to send a request outside.
- The mapping or the original text stays in the browser after the tab is closed.
- Another site can read the original text in this page.

### Chrome extension

- Automatic masking is on, and original text that was pasted or dropped reaches an AI site.
- Automatic masking is on, and the original of an uploaded DOCX, HWPX, PDF, picture or text file reaches an AI site.\
  Files that Hahoe cannot read, such as HWP and GIF, are uploaded as they are.
- An AI site or another site can read the mapping or the restored original values.
- The extension sends a request outside itself.\
  Downloading the models that read text in pictures from the demo site, the first time a picture or PDF is uploaded, does not count.

### Windows program

- The program sends a request outside.
- The masking shortcut is pressed, but the original text is pasted.
- The program reads the clipboard when no shortcut was pressed and nothing was copied in its window.
- The installer installs a file whose SHA-256 is not the one GitHub gives.

## What is not a security problem

Personal data that was missed, or text masked by mistake, is a matter of detection accuracy.\
Report it with made-up values as a [missed or wrongly masked](https://github.com/Timu-code/hahoe/issues/new?template=detection.yml) issue.
