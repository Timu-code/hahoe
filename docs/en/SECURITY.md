# Security policy

[한국어](../../SECURITY.md) · English

Hahoe is built to keep the original text and the mapping, the table of what was masked, on your device.\
Please report anything that breaks this in private, not as a public issue.

## How to report

Use the [private report form](https://github.com/Timu-code/hahoe/security/advisories/new). Only you and the maintainer can see it.\
Leave out real personal data, and describe how to reproduce the problem with made-up values.

One person maintains this project, so an answer may take a while.\
Only the demo, the latest release and the latest version of the Chrome extension get fixes.

## What counts as a security problem

- Masking is on, but the original text reaches an AI site.
- The original text, the mapping or restored values leave the device, or a website can read them.
- The original text or the mapping stays on the disk although the user did not choose that.
- An exported mapping file can be opened without its password.
- The installer installs a file whose SHA-256 is not the one GitHub gives.

## What does not count as a security problem

- A file that Hahoe cannot read, such as HWP or GIF, is uploaded as it is.\
  This is a known limit, and Hahoe says so on the screen when it happens.
- Personal data is missed, or other text is masked by mistake. Report it as an [issue](https://github.com/Timu-code/hahoe/issues/new?template=detection.yml).
