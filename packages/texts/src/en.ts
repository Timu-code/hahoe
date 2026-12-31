/**
 * What Hahoe says on screen, in English. The same names as in ko.ts, which the type check compares.
 * People, numbers and addresses in the examples are American, as an English text is read by the model for English.
 */
import type * as ko from './ko';

/** 1 place, 2 places */
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Said in more than one place */
export const SHARED: typeof ko.SHARED = {
  language: 'Language (언어)',
  system: 'System',
  languageNow: 'Change now',
  languageSwitch: 'Switch',
  settings: 'Settings',
  back: 'Back',
  cancel: 'Cancel',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Could not copy. Select the text and copy it yourself.',
  maskedCopied: 'Masked text copied',
  restoredCopied: 'Restored answer copied',
  answerCopied: 'Answer copied',
  cleared: 'Text and mapping cleared',
  bringBack: 'Bring back what was cleared',
  broughtBack: 'Text and mapping are back',
  dropHere: 'Drop it here',
  toLight: 'Switch to light mode',
  toDark: 'Switch to dark mode',
  example: 'Example',
  aiAnswer: 'AI answer',
  restoredAnswer: 'Restored answer',
  mapping: 'Mapping',
  partial: 'Mask in part',
  kindIsOff: 'To use this, turn on this type in “What to mask” first.',
  standIns: 'Made-up values',
  standInsNote: 'Replaces names, phone numbers and emails with made-up ones. Example: Arden Whitlock instead of [NAME1]. If the AI turns the name into a nickname or writes it in another alphabet, the original name cannot be restored.',
  typesReset: 'Types to mask reset to the defaults',
  waysReset: 'Replacement settings reset to the defaults',
  findsWith: (model, words) => `Detection model ${model ? 'on' : 'off'}${words ? `, ${count(words, 'word')} to always mask` : ''}`,
  kinds: (types) => count(types, 'type'),
  placeholders: 'Placeholders',
  madeUp: 'Made-up values',
  // Where the data stays, with the word that goes before it
  thisBrowser: 'in this browser',

  // The detection model
  howFound: 'Rules find values with a fixed format, such as phone numbers. The detection model finds names and addresses.',
  modelLoading: 'Preparing model',
  modelFailed: 'Could not load the detection model',
  readyDetail: (where) => `Rules find values with a fixed format, such as phone numbers, emails, Social Security numbers and card numbers. The detection model finds values that depend on context, such as names and addresses. All of it happens ${where}.`,
  rulesOnlyDetail: 'Only rules are used. Values with a fixed format, such as phone numbers, emails, Social Security numbers and card numbers, are still masked, but names and addresses may be missed. Check the text yourself before you send it.',
  modelNotDownloaded: 'The detection model for English could not be downloaded. Check your internet connection. Editing your text about a minute later starts the download again.',
  foundLate: (n) => `${n > 0 ? `${count(n, 'more value')} masked since you copied` : 'The masked text has changed since you copied it'}. Copy it again.`,
  loadingNote: 'Names and addresses will also be masked as soon as the detection model is ready. If you send the text before then, be sure to check it yourself.',
  failedNote: 'Without the detection model only rules are used, so most names, addresses and the like are missed. Be sure to check before you send.',

  // Found values
  maskedOf: (found, masked) => `${masked} of ${count(found, 'value')} masked`,
  alwaysMask: (word) => `Always mask ‘${word}’`,
  alwaysAdded: (word) => `‘${word}’ is masked too. It was added to the words to always mask in the settings.`,
  byModel: (percent) => `found by the detection model (${percent}% sure)`,
  byRule: 'found by a rule',
  byAlways: 'one of the words to always mask',
  spanTitle: (value, kind, how, on) => `${value}\n${kind}, ${how}\nClick to ${on ? 'unmask' : 'mask'} every copy of this value`,

  // Restoring an answer or a file the AI made
  emptyMapping: 'The mapping is empty, so nothing could be restored.',
  nothingToRestore: 'There are no placeholders to restore.',
  leftAsIs: (tags) => `Placeholders that are not in the mapping were left as they are: ${tags}`,
  fromEarlier: (values) =>
    `This answer has personal details from an earlier text. Check that they belong here: ${values.slice(0, 3).join(', ')}${values.length > 3 ? ` and ${values.length - 3} more` : ''}`,
  nextText: 'Next text',
  nextTextTip: 'Clears the text and the answer. The mapping stays.',
  fileRestored: (name, n, more) => `Restored ${count(n, 'placeholder')} in ${name} and saved it.${more}`,
  fileNothing: (name, more) => `There are no placeholders to restore in ${name}.${more}`,
  restorePdf: 'PDF files cannot be restored. Ask the AI to make a DOCX file instead.',
  restoreHwp: 'HWP files cannot be restored. Save the file as HWPX in Hancom Office and open that.',
  restoreDoc: 'Old Word files (DOC) cannot be restored. Save the file as DOCX in Word and open that.',
  restoreTypes: 'Only DOCX, XLSX, PPTX, text and HWPX (Korea’s Hancom Office) files can be restored.',
  unreadable: 'Could not read the file. It may be locked with a password or damaged.',

  // What a masked file still holds
  pictures: (n) => count(n, 'picture'),
  objects: (n) => count(n, 'embedded object'),
  and: ' and ',

  // The mapping as a file
  mappingFile: (when) => `Hahoe mapping ${when}.json`,
  nothingToSave: 'Copy the masked text first, then you can export',
  saveMapping: 'Downloads the mapping as a file locked with a password. If you forget the password, nobody can open the file. It stays in your downloads folder, so delete it when you are done with it.',
  openMapping: (name) => `Enter the password that opens this file: ${name}`,
  download: 'Download',
  open: 'Open',
  replaceMapping: 'Clear and import',
  shortPassword: (min) => `The password must have at least ${min} characters.`,
  otherPassword: 'The two passwords are different.',
  wrongPassword: 'The password is not correct.',
  tooBig: (mb) => `The file is too big. Files up to ${mb} MB can be opened.`,
  notMapping: 'This is not a mapping file exported by Hahoe.',
  mappingSaved: 'Mapping downloaded.',
  imported: (n) => `Imported ${count(n, 'value')} into the mapping.`,
  importedNothing: 'Every value in the file is already in the mapping.',
};

/** The demo page, the installed app and the page in the Windows program */
export const PAGE: typeof ko.PAGE = {
  languageLater: 'This changes the next time you open the page. If you change it now, the text you typed and any unsaved mapping are cleared.',
  languageAsk: 'Switch to English?\nThe text you typed and the mapping will be cleared.',
  languageNotKept: 'The language could not be changed, because the browser blocks saving.',
  example: `Reply to this customer message.
Hi, this is Emily Carter. I returned my order last week. Please mail the refund check to 214 Maple Street, Springfield, IL 62704.
You can call me at 212-555-0147.`,
  exampleValues: ['Emily Carter', '214 Maple Street, Springfield, IL 62704', '212-555-0147'],
  exampleAnswer: (customer, paidTo, phone) =>
    `Dear ${customer},\nThank you for your message. We will mail your refund check to ${paidTo}.\nWe will call you at ${phone} when it is on its way.`,
  onChrome: {
    text: `Write an email that invites Maria Garcia to a job interview.
The interview is on March 12 at 2 p.m., and her email address is maria@example.com.
Questions go to David Chen in HR (212-555-0147).`,
    values: [['Maria Garcia', 'NAME'], ['maria@example.com', 'EMAIL'], ['David Chen', 'NAME'], ['212-555-0147', 'PHONE']],
    answer: ([applicant, , contact, phone]) =>
      `Dear ${applicant},\nWe would like to invite you to an interview on March 12 at 2 p.m.\nIf you have any questions, please call ${contact} in HR at ${phone}.`,
  },
  onWindows: {
    text: `Write a short message to my coworker Sarah Miller.
The new laptop for Kevin Brown goes to 88 Oak Avenue, Springfield, IL 62704.
The number to call before it ships is 212-555-0147.`,
    values: [['Sarah Miller', 'NAME'], ['Kevin Brown', 'NAME'], ['88 Oak Avenue, Springfield, IL 62704', 'ADDRESS'], ['212-555-0147', 'PHONE']],
    answer: ([coworker, receiver, address, phone]) =>
      `Hi ${coworker},\nThe new laptop for ${receiver} is going to ${address}.\nCould you call ${phone} before it ships?`,
  },
  names: ['Emily Carter', 'John Smith', 'Maria Garcia', 'David Chen'],
  // English has no particles to change. What changes is how the AI writes the placeholder.
  namesAnswer: '[NAME1] is giving the talk. The slides are from [Name 1] too, and [name1] will share them on Friday.',
  thisPc: 'on this PC',
  thisDevice: 'on this device',

  // The detection model
  restartToLoad: 'To load it again, quit the program and start it again.',
  refreshToLoad: 'Reload the page to load it again.',
  modelOpening: 'Opening the detection model.',
  modelDownload: (where, megabytes) => `The detection model (${megabytes} MB) is downloaded once and kept ${where}.`,
  meanwhile: 'Until it is ready, rules still mask values with a fixed format, such as phone numbers, emails, Social Security numbers and card numbers. Names and addresses are found once the detection model is ready.',
  modelReady: 'Detection model ready',
  modelReadyOffline: 'Ready to use offline',
  tryOffline: 'See for yourself: disconnect from the internet and paste some text. Personal data in it is still masked.',
  maskedOffline: 'Masked without an internet connection.',
  modelOff: 'Detection model off',
  modelOffDetail: 'Rules mask values with a fixed format, such as phone numbers, emails, Social Security numbers and card numbers. Most names and addresses are missed, so check the text yourself before you send it.',
  modelStopped: 'The detection model stopped',
  modelStoppedDetail: 'Only rules are used. Names and addresses may be missed, so check the text yourself before you send it.',
  modelHintProgram: 'With this off, most names and addresses are missed.',
  modelsInProgram: 'The model for Korean is part of the program. The one for English (18 MB) is downloaded from the demo site once, when it is first needed.',
  rulesHintProgram: 'Using only rules takes less memory, but most names and addresses are missed. Check the text yourself before you send it.',
  rulesHint: 'Using only rules means no detection model to download (18 MB for English, 14.7 MB for Korean) and less memory, but most names and addresses are missed. Check the text yourself before you send it.',

  // Masking
  copyMaskedText: 'Copy masked text',
  insertOwn: 'Use my own text',
  clearText: 'Clear',
  tryExample: 'Try an example',
  playAgain: 'Play again',
  scanning: 'Looking for personal data in the text. You can copy it when this is done.',
  modelOffNote: 'The detection model is off, so most names, addresses and the like are missed. Be sure to check before you send.',
  nextInApp: 'Paste it into the AI app. When you get the answer, put it in Restore.',
  nextInChat: 'Paste it into the AI chat, and put the answer you get in the answer box.',
  keepTab: 'Keep this tab open, or the answer cannot be restored.',
  addMissed: 'If something was missed, select it to mask it too.',
  commandCopied: 'Install command copied. Paste it into PowerShell and press Enter.',
  nothingFound: 'Nothing found',
  keptValue: (value) => `${value}\nA value you sent earlier. It is used to restore answers`,
  maskedValue: (value) => `${value}\nClick to unmask it`,
  typesAndWords: (types, words) => `${count(types, 'type')} and ${count(words, 'word')} masked`,
  types: (types) => `${count(types, 'type')} masked`,
  withoutModel: (masked) => `${masked}, detection model off`,

  // Restoring
  restored: (n) => `${count(n, 'value')} restored`,
  keepTip: 'Turn on "Keep the mapping while I switch apps" under the mapping, and you can still restore after a visit to the AI app.',

  // Opening a file
  readHwp: 'HWP files cannot be read yet. Save the file as HWPX in Hancom Office and open that, or copy the text and paste it.',
  readPdf: 'Could not read the PDF file. Copy the text and paste it.',
  readDoc: 'Old Word files (DOC) cannot be read. Save the file as DOCX in Word and open that.',
  readTypes: 'Only DOCX, PDF, picture, text and HWPX (Korea’s Hancom Office) files can be opened.',
  tooBig: (mb) => `The file is too big. Files up to ${mb} MB can be opened, and PDFs up to 200 pages.`,
  readingPicture: 'Reading the text in the picture.',
  readingPdf: 'Reading the text in the PDF.',
  readingDownload: 'The first time, the files needed for reading (about 15 MB) are downloaded.',
  reading: (at) => `Reading the text. ${at}`,
  pageOf: (pages, page) => `Page ${page} of ${pages}`,
  lineOf: (lines, line) => `Line ${line} of ${lines}`,
  noLetters: 'No text was found.',
  noText: 'There is no text to extract. The document may be made of pictures instead of text.',
  textTaken: (name, letters) => `Extracted ${letters} characters of text from ${name}.`,
  longText: 'The text is long, so searching it takes a while.',
  checkLetters: 'Some characters may have been read wrong, so check them.',
  readFailedProgram: 'Could not read the file. Quit Hahoe and start it again.',
  readFailed: 'Could not read the file. Check your internet connection and open it again.',

  // The answer
  copyRestored: 'Copy restored answer',
  copyAnswer: 'Copy answer',

  // Saving the masked file
  checkAndSave: 'Check and save',
  saveFile: 'Save as file',
  maskedPage: (page) => `Page ${page}, masked`,
  savedOver: 'The text or what to mask changed while the file was being saved, so it was not saved.',
  fileKept: (what) => `Masked file saved. It still contains ${what}, unchanged, and personal data in there could not be masked. Check before you send it.`,
  fileSavedForApp: 'Masked file saved. Upload this file to the AI app.',
  fileNameByRules: 'The file name was checked without the detection model, so make sure it does not still contain anyone’s name.',
  fileSavedForChat: 'Masked file saved. Upload this file to the AI chat.',
  saveFailed: 'Could not save the file. Copy the masked text and use that.',

  // The mapping
  mappingOf: (n) => `Mapping, ${count(n, 'value')}`,
  mappingSavedTitle: 'Mapping downloaded',
  mappingClash: (n) =>
    `The imported mapping and the current one do not match in ${count(n, 'place')}, where a placeholder or a value is paired differently. ` +
    'Clear the current text and mapping and import? After that, answers you got with the current mapping cannot be restored.',

  // The installed app on a phone
  clipboardEmpty: 'The clipboard is empty.',
  pasteByHand: 'Press and hold the text box to paste.',
  shareFailed: 'Could not share. Copy the text and paste it.',
};

/** The side panel and the options page of the extension */
export const PANEL: typeof ko.PANEL = {
  languageLater: 'This changes the next time you open the side panel. If you change it now, the text you typed in the panel is cleared.',
  example: `Hello, this is John Smith from customer support.
Our customer Emily Carter (212-555-0147, emily.carter@example.com) asked for a refund of the order placed on March 12.
The refund check goes to 214 Maple Street, Springfield, IL 62704.
Please draft an email to Emily Carter about it.`,
  // The steps
  source: 'Your text',
  tryExample: 'Try an example',
  news: 'Hahoe now works with English text too',
  newsNote: 'It finds names and addresses in English text as well. The detection model for English (18 MB) is downloaded once, when it is first needed.',
  newsTry: 'Try an English example',
  newsClose: 'Close',
  masked: 'Masked text',
  clear: 'Clear',
  pasteSource: 'Paste the text you want to send to the AI',
  change: 'Change',
  typesAndWords: (types, words) => `Masks ${count(types, 'type')} and ${count(words, 'word')} from your own list.`,
  types: (types) => `Masks ${count(types, 'type')}.`,
  finding: 'Searching',
  clickHint: 'Click a value to unmask or mask it. Select anything that was missed to add it.',
  keysHint: 'Enter unmasks or masks a value, and the arrow keys move to the next one.',
  pasteAnswer: 'Paste the AI answer',
  restoresItself: (sites) => `Answers you copy on ${sites} are restored on their own. Only put answers from elsewhere here.`,
  restoreOff: 'Restoring on copy is off. Paste the AI answer here.',
  restore: 'Restore',
  restoreFile: 'Restore file',
  restoreFileTip: 'Saves a copy of a file the AI made (DOCX, XLSX, PPTX, text, or HWPX from Korea’s Hancom Office) with the original values in place of the placeholders. The file is not sent anywhere.',
  restoredCount: (n, some) => `${count(n, 'value')} restored${some ? ', some not' : ''}`,
  notRestored: 'Not restored',
  newAnswer: 'New answer',
  stays: 'Your text stays in this browser',

  // The mapping
  countUnit: ' values',
  startOver: 'Start over',
  askStartOver: 'Clear the text and the mapping and start over? After that, placeholders in answers you already have cannot be turned back into the original values.',
  notBroughtBack: 'Could not bring back the mapping. Only the text is back.',
  notCleared: 'Could not clear the mapping, so the original values are still there. Clear it again, or reopen the panel and start over.',
  mappingEmpty: 'Nothing here yet. Values are added when you copy the masked text or paste on an AI site.',
  mappingHint: 'It is only in the memory of this browser. It is gone when you close the browser or Hahoe is updated, so restore the answers you have before that, or export the mapping.',
  password: 'Password (8 characters or more)',
  passwordAgain: 'Password again',
  exportFile: 'Export',
  importFile: 'Import',
  notTakenIn: 'Could not import the mapping. Reopen the panel and import it again.',
  pickMapping: 'Mapping file to import',
  mappingClash: (n) => `The imported mapping and the current one do not match in ${count(n, 'place')}, where a placeholder or a value is paired differently. Clear the current mapping and import? After that, answers you got with the current mapping cannot be restored.`,

  // What is going on
  rulesOnly: 'Rules only',
  rulesOnlyDetail: 'The detection model is turned off in the settings. Rules find values with a fixed format, such as phone numbers, emails, Social Security numbers and card numbers. Most names and addresses are missed.',
  ready: 'Ready',
  loadingDetail: 'If you paste now, rules still mask values with a fixed format, such as phone numbers, emails, Social Security numbers and card numbers. Names and addresses are found once the detection model is ready.',
  modelDownload: 'The detection model for English (18 MB) is downloaded from the demo site once, when it is first needed.',
  failed: 'Something went wrong during the search. Edit the text again or reopen the panel.',
  findingAgain: 'Searching the changed text again. You can copy it when this is done.',
  modelOffNote: 'The detection model is off, so only rules were used. Most names, addresses and the like are missed, so be sure to check before you send.',
  checkNote: 'Hahoe looks for personal data in English and Korean text, and it can miss some. Check the text, then copy and paste it into the AI chat.',
  notStored: 'Could not save to the mapping. Answers to the text you just copied cannot be restored, so reopen the panel and copy again.',
  copyConflict: 'The mapping changed in the meantime, so other placeholders were given. Copy again with the copy button.',

  // The top and the foot
  sourceCode: 'See the source code on GitHub',
  darkScreen: 'Dark mode',
  nothingSent: 'What you type is not sent anywhere',
  nothingSentWhy: 'Everything happens in this browser.',
  downloads: 'Only models are downloaded, once each',
  downloadsWhy: 'They come from the demo site. The detection model for English is downloaded when it is first needed, and the models that read text in pictures when you first upload a picture or a PDF. No text or files are sent. The detection model for Korean and the program files are part of the extension.',
  filesToo: 'Files you upload are masked too',
  filesTooWhy: 'DOCX, PDF, picture, text and HWPX (Korea’s Hancom Office) files are swapped for a masked copy. Text in pictures can be read wrong, so check the picture that was uploaded. Other files, such as GIF or the older HWP, are uploaded as they are.',
  noPromise: 'There is no guarantee that all personal data is found',
  noPromiseWhy: 'Check the masked text once more before you send it.',
  privacy: 'Privacy policy',
  privacyPage: 'https://timu-code.github.io/hahoe/privacy.en.html',
  licenses: 'Third-party licenses',
  report: 'Report a problem',

  // Settings: the parts, and under the name of each what is chosen there
  sites: 'Sites to use it on',
  sitesOn: (names) => names || 'All off',
  itself: (on) => `Automatic masking ${on ? 'on' : 'off'}`,
  find: 'Detection',
  ways: 'How values are replaced',
  screen: 'Display',
  theme: 'Theme',
  light: 'Light',
  dark: 'Dark',
  keysAndFile: 'Shortcut and settings file',
  keysAndFileSays: 'Export, import, reset',
  sitesHint: 'On a site that is off, pasted text and uploaded files are not masked, and copied text is not restored.',
  onSites: 'On AI sites',
  autoMask: 'Mask automatically when I paste text or upload a file',
  autoMaskHint: 'Files that cannot be read, such as GIF or HWP (Korea’s Hancom Office), are uploaded as they are.',
  showFirst: 'Show me the masked text before it is pasted or uploaded',
  showFirstHint: 'You see the result before the site gets the text or file. It only goes in when you press Paste, Upload or Enter.',
  checkTyped: 'Check text I typed myself before it is sent',
  checkTypedHint: 'If there is unmasked personal data, Hahoe asks before sending whether to mask it.',
  restoreOnCopy: 'Restore the original values when I copy',
  peek: 'Show the original value when I hover over a placeholder',
  peekHint: 'Selecting a placeholder shows it too. Turn this off while you share your screen.',
  notices: 'Show a notice after masking or restoring',
  noticesHint: 'Warnings and errors show even when this is off.',
  useModel: 'Find names and addresses with the detection model',
  modelsFrom: 'The model for Korean is part of the extension. The one for English (18 MB) is downloaded from the demo site once, when it is first needed.',
  rulesHint: 'Using only rules is faster and takes less memory, but most names and addresses are missed. Check the text yourself before you send it.',
  typesTitle: 'What to mask',
  defaults: 'Back to the defaults',
  always: 'Words to always mask',
  alwaysExample: 'e.g. Project Dawn, Bluebird Trading',
  alwaysHint: 'Separate them with commas. They are masked like [PRIVATE1].',
  keep: 'Save the words to always mask on this device',
  kept: 'They stay after you close the browser. They are saved in the browser profile on this device, without encryption.',
  notKept: 'They are cleared when you close the browser.',
  shortcut: 'Shortcut',
  shortcutHint: 'The shortcut that opens Hahoe is set on the browser’s page for extension shortcuts.',
  setShortcut: 'Set the shortcut',
  move: 'Move settings',
  moveHint: 'Export your settings to a file to import them in another browser or on another device. Importing replaces the current settings. The language and dark mode are set on each device separately.',
  withWords: 'Include the words to always mask',
  notEncrypted: 'The file is not encrypted, so be careful where you keep it.',
  pickSettings: 'Settings file to import',
  settingsImported: (name, more) => `Imported the settings from ${name}.${more}`,
  wordsImported: 'The words to always mask were replaced with those in the file too.',
  notSettings: (name) => `${name} is not a Hahoe settings file, so it was not imported.`,
  askDefaults: 'Set everything back to the defaults, including the sites Hahoe works on, what to mask, the language and dark mode?',
  allDefaults: 'All settings to defaults',
  wordsStay: 'The words to always mask are not removed.',
  settingsReset: 'Settings are back to the defaults',
};

/** What Hahoe says on the AI sites */
export const SITE: typeof ko.SITE = {
  reload: 'Text cannot be masked in this tab, so it was not pasted. Reload the tab and paste it again.',
  reloadFiles: 'Files cannot be masked in this tab, so nothing was uploaded. Reload the tab and upload again.',
  lateFiles: 'Files cannot be masked in this tab, so the upload was stopped. If a file went up anyway, remove it, then reload the tab and upload again.',
  stray: 'Text pasted outside the message box was not put in. Click the message box and paste again.',
  filesElsewhere: 'The chat changed while the files were being masked, so they were not uploaded. Upload them again in the right chat.',
  strayDrop: 'Text dropped outside the message box was not put in. Drop it on the message box.',
  masking: 'Masking personal data…',
  maskingPdf: 'Finding and masking personal data in the PDF. Each page takes a few seconds…',
  downloading: 'Downloading the models that read text in pictures and PDFs, this first time only (about 15 MB)…',
  downloadingModel: 'Downloading the detection model for English, this first time only (18 MB)…',
  notDownloaded: 'The detection model for English has not been downloaded yet, so names, addresses and the like may still be there. Check your internet connection, and look over the text or file before you send it.',
  close: 'Close',
  openPanel: 'Open the side panel',

  // A paste
  masked: (n) => (n > 0 ? `Masked personal data in ${count(n, 'place')}.` : 'Found no personal data to mask.'),
  maskedByRules: (n) => (n > 0 ? `Rules masked ${count(n, 'value')}.` : 'Rules found nothing to mask.'),
  pastedAsIs: 'Found no personal data to mask, so the text was pasted as it is.',
  pastedAsIsByRules: 'Rules found nothing to mask, so the text was pasted as it is.',
  modelOff: 'The detection model is off, so names, addresses and the like may still be there.',
  noModel: 'The search ran without the detection model, so names, addresses and the like may still be there.',
  noModelPasted: 'Masked with rules only, without the detection model. Names, addresses and the like may still be there, so check before you send.',
  restoresOnCopy: 'When you copy the answer, the original values come back.',
  restoreInPanel: 'You can restore the answer in the side panel.',
  notPasted: 'Could not mask the text, so it was not pasted. Mask it in the side panel.',

  // Uploaded files
  filesMasked: (files, n) => (n > 0 ? `Masked personal data in ${count(n, 'place')} across ${count(files, 'file')}.` : 'Found no personal data to mask in the files.'),
  filesMaskedByRules: (files, n) => (n > 0 ? `Rules masked ${count(n, 'value')} across ${count(files, 'file')}.` : 'Rules found nothing to mask in the files.'),
  filesUploaded: (files, n) =>
    n > 0 ? `Uploaded ${count(files, 'file')} with personal data masked in ${count(n, 'place')}.` : 'Found no personal data to mask in the files.',
  filesUploadedByRules: (files, n) => (n > 0 ? `Uploaded ${count(files, 'file')} with ${count(n, 'value')} masked by rules.` : 'Rules found nothing to mask in the files.'),
  noModelUploaded: 'The files were masked with rules only, without the detection model, and uploaded. Names, addresses and the like may still be there, so check before you send.',
  notUploaded: 'Could not mask the files, so nothing was uploaded.',
  fileFailed: (why, file) => `Could not mask the files, so nothing was uploaded. ${why} (${file})`,
  tooBig: 'Files up to 50 MB can be masked, and PDFs up to 40 pages. Split the file, or if it does not need masking, turn off automatic masking in the settings and upload it.',
  broken: 'The file is damaged or locked with a password, so it could not be read.',
  hwp: 'HWP files cannot be read. Save the file as HWPX in Hancom Office and upload that.',
  doc: 'Old Word files (DOC) cannot be read. Save the file as DOCX in Word and upload that.',
  pdf: 'Could not read the PDF file.',
  unknown: 'Despite its name, this file cannot be read.',
  wentWrong: 'Something went wrong during masking.',
  noDownload: 'Could not download the models that read text in pictures and PDFs. Check your internet connection and upload again.',
  filesKept: (names, before) => `Files that cannot be masked ${before ? 'will be' : 'were'} uploaded as they are: ${names}.`,
  insideKept: (what, before) => `Inside the files, ${what} could not be masked and ${before ? 'will go' : 'went'} up unchanged.`,
  checkInside: 'Check that there is no personal data in there.',
  checkPainted: (before) => `Text in pictures and PDFs can be read wrong, so check that no personal data is left in the ${before ? 'masked' : 'uploaded'} file.`,

  // A copied answer
  copyRestored: (n) => `Restored the original values in ${count(n, 'place')} in the copied text.`,
  copyUnknown: (n) => `${count(n, 'placeholder')} not in the mapping ${n === 1 ? 'was' : 'were'} left as ${n === 1 ? 'it is' : 'they are'}.`,
  copyUpdated: 'Hahoe was updated, so nothing could be restored in this tab. Reload the tab.',
  copyWatched: 'This site can read the clipboard, so the original values were not restored. Restore the answer in the side panel, or turn off the clipboard permission in the site settings.',
  copyUnmapped: 'These placeholders are not in the mapping, so nothing could be restored. The mapping is gone when you close the browser or Hahoe is updated.',
  copyFailed: 'Could not restore the original values in the copied text. Restore it in the side panel.',

  // The preview before a paste or an upload
  textTitle: 'Preview of the masked text',
  textHint: 'Enter to paste, Esc to cancel',
  textKeys: 'Press Enter to paste it, or Esc to cancel.',
  filesTitle: 'Preview of the masked files',
  filesHint: 'Enter to upload, Esc to cancel',
  filesKeys: 'Press Enter to upload them, or Esc to cancel.',
  upload: 'Upload',
  insert: 'Paste',

  // The check before a message is sent
  checking: 'Checking for personal data before sending…',
  checkingAgain: 'Still checking, now with your changes…',
  maskedByRulesSent: 'Masked with rules only, without the detection model, and sent. Names, addresses and the like may still be there.',
  notReplaced: 'Could not swap the text in the message box for the masked text, so it was not sent. Check the text.',
  unmasked: (n) => `There is unmasked personal data in ${count(n, 'place')}.`,
  maybeMore: 'Only rules were used, without the detection model, so there may be more names, addresses and the like.',
  sendTitle: 'Check before sending',
  sendHint: 'Enter to mask and send, Esc to edit',
  sendKeys: 'Press Enter to mask it and send it, or Esc to go back without sending.',
  edit: 'Edit',
  sendUnmasked: 'Send unmasked',
  sendAsIs: 'Send as it is',
  maskAndSend: 'Mask and send',
  uncheckedTitle: 'Could not check',
  uncheckedHint: 'Enter to check again, Esc to edit',
  uncheckedKeys: 'Press Enter to check again, or Esc to go back without sending.',
  notSentYet: 'The check for personal data did not finish, so the message has not been sent yet.',
  namesNotChecked: 'The detection model is not ready, so names, addresses and the like were not checked. Look through the text before you send it.',
  checkAgain: 'Check again',
};

/** The Windows program */
export const PROGRAM: typeof ko.PROGRAM = {
  startsAlong: (on) => (on ? 'Starts with Windows' : 'Does not start with Windows'),
  languageLater: 'This changes once you quit Hahoe and start it again.',
  practice: 'Reply to this message.\nHi, this is Emily Carter. I moved, so please send my order to 214 Maple Street, Springfield, IL 62704. You can reach me at 212-555-0147 or emily.carter@example.com.',
  shown: [
    ['Hi, this is '],
    ['Emily Carter', '[NAME1]'],
    ['. I moved, so please send my order to '],
    ['214 Maple Street, Springfield, IL 62704', '[ADDRESS1]'],
    ['.'],
  ],
  next: 'Next',
  begin: 'Start',
  kind: (kind, n) => `${kind} × ${n}`,
  nothingToSave: 'Paste or copy masked text first, then you can export',

  // Why it did not paste or copy
  moved: 'The window or the text box changed. Click where you want to paste and try again.',
  taken: 'Other text was copied in the meantime. Copy the text you want to send, then press the shortcut again.',
  newer: 'Other text was copied in the meantime, so it was left alone. Copy the answer again and press the shortcut.',
  keysHeld: 'The keys are still held down. Let go of the shortcut and try again.',
  clipboardBusy: 'Another program is using the clipboard. Try again in a moment.',
  clipboardFailed: 'Could not write to the clipboard.',

  // The notices of the two shortcuts
  notYetPasted: 'Not pasted yet',
  maskedWaits: 'The masked text is on the clipboard. Click the text box and paste with Ctrl+V.',
  originalWaits: 'The original text, in which nothing to mask was found, is on the clipboard. Click the text box and paste with Ctrl+V.',
  notPasted: 'Nothing was pasted',
  notCopied: 'Could not copy',
  clipboardUnread: 'Could not read the clipboard',
  plainPaste: '. Ctrl+V pastes the original text.',
  nothingToMask: 'There is no text to mask on the clipboard',
  copyFirst: 'Copy the text first, then press the shortcut again.',
  finding: 'Looking for personal data',
  modelNotOpened: 'Could not open the detection model, so names and addresses cannot be found. Press the shortcut again, and if that does not help, quit Hahoe and start it again.',
  notChecked: 'Could not check for personal data. Press the shortcut again.',
  downloading: 'Downloading the model for English',
  downloadingOnce: 'This is a one-time download (18 MB). The masked text is pasted when it finishes.',
  notDownloaded: 'The detection model for English could not be downloaded. Check your internet connection and press the shortcut again.',
  stillDownloading: 'The detection model for English is still downloading. Press the shortcut again in a moment.',
  pasted: (n) => `Pasted with ${count(n, 'value')} masked`,
  pastedAsIs: 'Found nothing to mask, so it was pasted as it is',
  mayHaveMissed: 'The search ran without the detection model, so names and addresses may have been missed.',
  withoutEnglish: 'The model for English is not there yet, so English names and addresses may have been missed. Check the text before you send it.',
  checkOnce: 'Check it once before you send.',
  notRestored: 'Could not restore',
  unmapped: 'These placeholders are not in the mapping. After you start over or quit the program, earlier values cannot be restored.',
  nothingToRestore: 'There are no placeholders to restore',
  copyAnswerFirst: 'Copy the AI answer first, then press the shortcut again.',
  restored: (n) => `Copied with ${count(n, 'value')} restored`,
  leftAsIs: (n) => `${count(n, 'placeholder')} not in the mapping ${n === 1 ? 'was' : 'were'} left as ${n === 1 ? 'it is' : 'they are'}.`,
  pasteAnywhere: 'Paste it wherever you want.',

  // The window
  smaller: 'Restore down',
  larger: 'Maximize',
  closed: 'Only the window was closed',
  stillListening: 'The shortcuts still work. Open the window again with the Hahoe icon at the right end of the taskbar.',
  notListening: 'The shortcuts are off. Open the window again with the Hahoe icon at the right end of the taskbar.',
  values: (n) => count(n, 'value'),

  // The shortcuts
  off: 'off',
  on: 'on',
  oneOn: 'only one on',
  noneOn: 'not on',
  keysTaken: (keys) => `Could not turn on a shortcut that another program uses: ${keys}`,
  changeInSettings: 'You can change it in the settings.',
  keysFailed: 'Could not turn on the shortcuts',
  keysUsed: (keys) => `Used by another program: ${keys}. You can change it in the settings.`,
  sameAsExcel: 'This shortcut is the same as Paste Special in Excel and Word. While it is on, Hahoe gets it first.',
  pressKeys: 'Press the new shortcut',
  pressKeysHint: 'Press two or more of Ctrl, Alt and Shift together with a letter. Esc cancels.',
  badKeys: (keys) => `This shortcut cannot be used: ${keys}. Press two or more of Ctrl, Alt and Shift together with a letter.`,
  sameKeys: 'It is the same as the other shortcut. Press a different one.',
  keysChanged: (keys) => `Changed to ${keys}`,

  // Settings
  startFailed: 'Could not change it. You can change it under Startup apps in the Windows settings.',
  terminalFailed: 'Could not open the terminal. Paste the install command from the Hahoe repository on GitHub into PowerShell.',

  // The last paste
  now: 'Just now',
  minutesAgo: (n) => `${n} min ago`,
  hoursAgo: (n) => `${n} h ago`,
  maskedCount: (n) => `${count(n, 'value')} masked`,
  maskedNone: 'Nothing masked',
  recopyWithout: (word) => `Copy again without masking ‘${word}’`,
  recopyWith: (word) => `Always mask ‘${word}’ and copy again`,
  recopied: 'Copied again. Delete the text you pasted before, and paste with Ctrl+V.',
  recopiedWithout: (word, again) => `‘${word}’ is left unmasked. ${again} It stays unmasked until you start over.`,
  recopiedWith: (word, again) => `‘${word}’ is masked too. ${again}`,
  recopyFailed: 'Could not copy again. Try again in a moment.',

  // The first try
  tryAgain: 'Could not copy. Press the button again.',
  tryNow: (keys) => `Copied. Press ${keys} in Notepad.`,
  tryChange: 'Copied. Masked paste is off, so change its shortcut in the settings and press it.',
  tryTurnOn: 'Copied. Masked paste is off, so turn it on above and press the shortcut.',
};

/** After the name of a saved copy: contract (masked).docx */
export const FILES: typeof ko.FILES = {
  masked: 'masked',
  restored: 'restored',
};
