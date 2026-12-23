# Security policy

[한국어](../../SECURITY.md) · English

Hahoe is built so that the original text and the mapping never leave your device.\
Please report anything that breaks this in private, not as a public issue.

## How to report

Use the [private report form](https://github.com/Timu-code/hahoe/security/advisories/new), or press **Report a vulnerability** in the repository's **Security** tab.\
It uses GitHub's [private vulnerability reporting](https://docs.github.com/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability), and only you and the maintainer can see it.

Leave out real personal data, and describe how to reproduce the problem with made-up values.

## What counts as a security problem

[How it works](how-it-works.md#the-mapping) says where the original text and the mapping are kept.

### Demo page and installed app

- The original text, the masked text or the mapping goes to another site.
- The page's CSP can be bypassed to send a request outside.
- The mapping or the original text stays in the browser after the tab is closed.
- The mapping is written to disk, other than in a locked file the user exports.\
  (It is in session storage only when "keep the mapping when switching apps" is on in the installed app.)
- An exported mapping file can be opened without its password.
- Another site can read the original text in this page.

### Chrome extension

- Automatic masking is on, and original text that was pasted or dropped reaches an AI site.
- Automatic masking is on, and the original of an uploaded DOCX, HWPX, PDF, picture or text file reaches an AI site.\
  A PDF in which nothing was found, and files Hahoe cannot read such as HWP and GIF, are uploaded as they are.
- An AI site or another site can read the mapping or the restored original values.
- The extension sends a request outside itself, other than downloading the models that read pictures from the demo site the first time a picture or PDF is uploaded.
- The mapping is written to disk, other than in a locked file the user exports.\
  (Words to always mask are on disk only when "save on this device" is on.)
- An exported mapping file can be opened without its password.

### Windows program

- The program sends a request outside.
- The masking shortcut is pressed, but the original text is pasted.
- The program reads the clipboard when no shortcut was pressed and nothing was copied in its window.
- The mapping or the original text is written to disk, other than in a locked file the user exports.\
  (Words to always mask are on disk only when the setting that saves them on this PC is on.)
- An exported mapping file can be opened without its password.
- The installer installs a file whose SHA-256 is not the one GitHub gives.

Personal data that was missed, or text masked by mistake, is a matter of detection accuracy and not a security problem.\
Report those with made-up values as a [detection issue](https://github.com/Timu-code/hahoe/issues/new?template=detection.yml).

## Supported versions

Only the [demo page](https://timu-code.github.io/hahoe/), the latest release and the latest version of the extension get fixes.

This project is maintained by one person, so an answer may take a while.
