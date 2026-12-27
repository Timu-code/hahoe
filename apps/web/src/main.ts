import { setUpLanguageChoice } from './language-choice';
import {
  createDictionaryDetector,
  detectAll,
  mask,
  MaskSession,
  restorations,
  type Detector,
  type MaskedSpan,
  type Restoration,
  type Span,
} from '@hahoe/core';
import {
  maskFile,
  maskName,
  nameText,
  MAX_FILE_BYTES,
  TextChanged,
  pagesType,
  textFromFile,
  UnreadableFile,
  type DocumentFile,
  type MaskedFile,
  type Unreadable,
} from '@hahoe/files';
import type { Finds } from '@hahoe/en';
import type { PageBox, Pages } from '@hahoe/files/pages';
import { DEFAULT_TYPES, PARTIAL_TYPES } from '@hahoe/ko';
import { LANGUAGE, OFFERED, PAGE, PROGRAM, SHARED } from '@hahoe/texts';
import { createRules, inParts, languagesFor } from '@hahoe/ui/detectors';
import { restoreAiFile, saveFile } from '@hahoe/ui/files';
import { KINDS, PACK, translatePage } from '@hahoe/ui/language';
import { keyOf, linkTwins, placeholderParts, spanTitle, stepMark } from '@hahoe/ui/marks';
import { setUpModels } from '@hahoe/ui/models';
import { BRING_BACK_MS, calm, cheer, drop as dropTiles, fadeOver, fillFrom, flyIn, glide, hop, oneByOne, placeOf, pop } from '@hahoe/ui/motion';
import { modelMissing } from '@hahoe/ui/site-files';
import { isAppScreen, setUpAppScreen, setUpSheet } from './app-screen';
import { copyText, desktop, NoModel, speakEnglish } from './desktop';
import { offerInstall } from './install';
import { installed, keepOn, savedMapping, saveMapping, setKeep } from './keep';
import { startModels } from './model-client';
import { reviewPages } from './pages-sheet';
import { offlineReady } from './offline';
import { setUpMappingFile } from './mapping-file';
import { keepNumbers, keepOptions, savedOptions, savedNumbers } from './options';
import { PAGE_IN_ENGLISH } from './page.en';
import { setUpProgramScreen } from './program-screen';
import { setUpScenes } from './scenes';
import { sharedText } from './share';

translatePage(PAGE_IN_ENGLISH);

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const els = {
  status: byId('status'),
  statusTitle: byId('status-title'),
  statusTip: byId('status-tip'),
  maskPanel: byId('panel-mask'),
  source: byId<HTMLTextAreaElement>('source'),
  preview: byId('preview'),
  count: byId('found-count'),
  example: byId<HTMLButtonElement>('example'),
  clearSource: byId<HTMLButtonElement>('clear-source'),
  editSource: byId<HTMLButtonElement>('edit-source'),
  addWord: byId<HTMLButtonElement>('add-word'),
  openFile: byId<HTMLButtonElement>('open-file'),
  fileInput: byId<HTMLInputElement>('file-input'),
  sourceNote: byId('source-note'),
  reading: byId<HTMLProgressElement>('reading'),
  maskedNote: byId('masked-note'),
  fileNote: byId('file-note'),
  showMasked: byId<HTMLButtonElement>('show-masked'),
  copyMasked: byId<HTMLButtonElement>('copy-masked'),
  saveMasked: byId<HTMLButtonElement>('save-masked'),
  types: byId('types'),
  typesDefault: byId<HTMLButtonElement>('types-default'),
  optionsMeta: byId('options-meta'),
  useModel: byId<HTMLInputElement>('use-model'),
  modelHint: byId('model-hint'),
  dictionary: byId<HTMLInputElement>('dictionary'),
  restorePanel: byId('panel-restore'),
  answerTitle: byId('h-answer'),
  answer: byId<HTMLTextAreaElement>('answer'),
  restored: byId('restored'),
  restoredCount: byId('restored-count'),
  exampleAnswer: byId<HTMLButtonElement>('example-answer'),
  newAnswer: byId<HTMLButtonElement>('new-answer'),
  rawAnswer: byId<HTMLButtonElement>('raw-answer'),
  showRestored: byId<HTMLButtonElement>('show-restored'),
  copyRestored: byId<HTMLButtonElement>('copy-restored'),
  restoreNote: byId('restore-note'),
  restoreFile: byId<HTMLButtonElement>('restore-file'),
  restoreInput: byId<HTMLInputElement>('restore-input'),
  answerNote: byId('answer-note'),
  shelf: byId('shelf'),
  mappingEmpty: byId('mapping-empty'),
  mappingHint: byId('mapping-hint'),
  reset: byId<HTMLButtonElement>('reset'),
  bringBack: byId<HTMLButtonElement>('bring-back'),
  keepWrap: byId('keep-mapping-wrap'),
  keep: byId<HTMLInputElement>('keep-mapping'),
  resetConfirm: byId('reset-confirm'),
  resetYes: byId<HTMLButtonElement>('reset-yes'),
  resetNo: byId<HTMLButtonElement>('reset-no'),
  theme: byId<HTMLButtonElement>('theme'),
  announce: byId('announce'),
};

/** The installed app on a phone lays the page out as a phone app (src/app-screen.ts) */
const app = isAppScreen()
  ? setUpAppScreen({
      commit: () => commitSession(),
      masked: () => maskedText,
      pasted: (tab) => (tab === 'mask' ? showMasked() : showRestored()),
      refresh: () => syncButtons(),
    })
  : null;
/** The window of the Windows program (src/program-screen.ts) */
const program = desktop
  ? setUpProgramScreen({
      mask: maskForShortcut,
      restore: restoreForShortcut,
      downloads: async (text) => els.useModel.checked && modelMissing(languagesFor(text, LANGUAGE)),
      startOver: () => els.reset.click(),
      missed: (word, { source, spans: found }) => canAdd(word, source, found),
      always: alwaysMask,
      values: () => committed.size,
      turned: () => render(),
    })
  : null;
/** Where the data stays, in the words of a page or of an app */
const here = desktop ? PAGE.thisPc : app ? PAGE.thisDevice : SHARED.thisBrowser;

/** How to load the model again once it failed. The program refuses a refresh, which would clear the mapping. */
const again = desktop ? PAGE.restartToLoad : PAGE.refreshToLoad;

const EXAMPLE = PAGE.example;
/** The names in it. A first visitor sees the example before the model has arrived, masked as the model masks it. */
const exampleNames: Detector = {
  ...createDictionaryDetector([PAGE.exampleValues[0]!, PAGE.exampleValues[2]!].map((text) => ({ text, type: 'NAME' }))),
  name: 'example',
};

const rules = createRules();
/** The languages of the text in the panel, whose models find in it */
let needed = languagesFor('', LANGUAGE);
/** The models are out of order since a scan went wrong, and not because one could not be loaded */
let stopped = false;
/**
 * The models run in a worker (about 500 KB of transformers.js), so the rules find matches in the meantime. Names,
 * addresses and other free-form data are only found while they are on and ready.
 */
const models = setUpModels(
  async (stop) => {
    // The service worker saves a model as the page loads it, so it must control the page first
    const offline = await offlineReady();
    // No progress callback: with one, transformers.js 4 requests every model file once more to size the
    // total, and without a service worker that downloads the model twice.
    const base = new URL('./', document.baseURI).href;
    return startModels({ base, browserCache: !offline && !desktop, blobThreads: desktop, downloads: desktop }, stop);
  },
  (ready) => {
    if (ready) stopped = false;
    showModelState();
    if (ready && needed.includes(ready)) void runDetection();
  },
);

/** The text panel is a box to write in, or shows the text with its values masked */
let editing = true;
let scanning = false;
/** The text changed and its scan has not started yet */
let scanDue = false;
/**
 * The text that spans were found in. Drawing always uses this text, never the text box, so offsets
 * cannot slip when the text box has changed and its new scan has not finished yet.
 */
let scanned = '';
/** What was found in it, and the same as it is masked (inParts) */
let detected: Span[] = [];
let spans: Span[] = [];
/** What goes to the AI, with every value masked from the start, also while values still move on screen */
let maskedText = '';
/** The masked part of each span that is on, by the span's end */
let masks = new Map<number, MaskedSpan>();
/** The text drawn with its values in the panel, or null while it is being written or scanned */
let drawn: string | null = null;
/** Values on their way to the mapping: the text still shows them (keyOf) */
let waiting = new Set<string>();
let stopDropping = () => {};
/** Text selected by the user that nothing found */
let picked = '';
/** The masked text on screen has been copied or shared */
let sent = false;

/** Mapping fixed when the masked text is copied. The installed app may have kept it (src/keep.ts). */
let committed = desktop ? new MaskSession(PACK, savedNumbers()) : savedMapping(PACK);
/** Mapping behind the masked text on screen: the fixed one and what this text adds */
let pending = committed.clone();
/** The buttons that save the mapping to a file and take it back */
let mappingFile: ReturnType<typeof setUpMappingFile> | undefined;

/** The answer panel is a box to paste in, or shows the answer restored */
let answering = true;
/** The answer is shown as it came from the AI */
let raw = false;
let restoredText = '';
/** How many values are back in the answer; the others still show their placeholder */
let landed = Infinity;
/** What stands in the answer for each value not back yet, with what takes its place */
let returning: { nodes: Node[]; value: Restoration }[] = [];
let stopReturning = () => {};

/** The file opened last, with the text read from it, which the source box may still hold */
type Opened = DocumentFile & { text: string; pages?: Pages; painted?: PageBox[] };
let opened: Opened | null = null;

function setOpened(file: Opened | null) {
  // One being saved is closed once that is done
  if (!saving) opened?.pages?.close();
  opened = file;
}
/** A masked copy of it is being made */
let saving = false;
const enabledTypes = new Set(DEFAULT_TYPES);
/** Types masked in part only: none until the user picks them */
const partialTypes = new Set<string>();
/** Per-value on/off choices the user clicked. Key: type + value */
const overrides = new Map<string, boolean>();
let runId = 0;

const isOn = (text: string, s: Span) => overrides.get(keyOf(text, s)) ?? enabledTypes.has(s.type);
/** A text too long for its panel scrolls inside it, where a moving value would be cut off */
const isLong = (text: string) => text.length > 600 || text.split('\n').length > 12;

/** The status line: what is going on in a few words, and in its tip what that means for finding */
function setStatus(title: string, detail: string, state: 'busy' | 'ready' | 'error' | 'off') {
  els.statusTitle.textContent = title;
  els.statusTip.textContent = detail;
  els.status.dataset.state = state;
}

/** What a model weighs that is downloaded, in MB */
const WEIGHS = { ko: 14.7, en: 18 };
/** The Windows program holds the model for Korean. It downloads the one for English from the demo site once a text needs it. */
const downloads = (languages: readonly Finds[]) => desktop && languages.includes('en');

/** How far the models are that the text in the panel needs */
function showModelState() {
  const state = models.state(needed);
  if (state === 'off') setStatus(PAGE.modelOff, PAGE.modelOffDetail, 'off');
  else if (state === 'ready') setStatus(PAGE.modelReady, SHARED.readyDetail(here), 'ready');
  else if (state === 'loading') {
    const missing = needed.filter((l) => models.state([l]) !== 'ready' && (!desktop || downloads([l])));
    const coming = missing.length ? PAGE.modelDownload(here, missing.reduce((sum, l) => sum + WEIGHS[l], 0)) : PAGE.modelOpening;
    setStatus(SHARED.modelLoading, `${coming} ${PAGE.meanwhile}`, 'busy');
  } else if (stopped) setStatus(PAGE.modelStopped, PAGE.modelStoppedDetail + ' ' + again, 'error');
  else if (downloads(needed) && models.state(['en']) === 'failed') {
    setStatus(SHARED.modelFailed, SHARED.modelNotDownloaded + ' ' + SHARED.rulesOnlyDetail, 'error');
  }
  else setStatus(SHARED.modelFailed, SHARED.rulesOnlyDetail + ' ' + again, 'error');
  updateMaskedNote();
}

const dictionaryWords = () => els.dictionary.value.split(/[,，\n]/).filter((w) => w.trim());

function dictionaryDetector(): Detector {
  return createDictionaryDetector(dictionaryWords().map((text) => ({ text })));
}

/** While a text is being scanned, the masked text belongs to the older one, so hold copying until the scan ends */
function setScanning(on: boolean) {
  scanning = on;
  els.preview.setAttribute('aria-busy', String(on));
  updateMaskedNote();
  syncButtons();
}

/** Which buttons show, for the step each panel is at. The filled one is the next thing to do. */
function syncButtons() {
  mappingFile?.sync();
  const text = els.source.value;
  const hasText = text.trim() !== '';
  els.source.hidden = !editing;
  els.preview.hidden = editing;
  els.clearSource.hidden = !editing || !hasText;
  els.example.hidden = !editing || hasText;
  els.showMasked.hidden = !editing;
  els.showMasked.disabled = !hasText;
  els.editSource.hidden = editing;
  // The example is not the visitor's own text: this button is where their own goes in
  els.editSource.textContent = text === EXAMPLE ? PAGE.insertOwn : PAGE.changeText;
  els.copyMasked.hidden = editing;
  els.copyMasked.disabled = scanning || !maskedText;
  els.addWord.hidden = editing || !picked;
  els.addWord.textContent = picked ? SHARED.alwaysMask(picked) : '';
  // A file can be saved masked while the panel still holds its text, once that text is scanned
  els.saveMasked.hidden = editing || !opened || text !== opened.text;
  els.saveMasked.disabled = scanning || saving || scanned !== opened?.text;
  els.saveMasked.textContent = opened?.pages ? PAGE.checkAndSave : PAGE.saveFile;

  const hasAnswer = els.answer.value.trim() !== '';
  els.answer.hidden = !answering;
  els.restored.hidden = answering;
  els.exampleAnswer.hidden = !answering || hasAnswer || !exampleAnswer();
  els.newAnswer.hidden = answering;
  els.rawAnswer.hidden = answering;
  els.restoreFile.hidden = !answering;
  els.showRestored.hidden = !answering;
  els.showRestored.disabled = !hasAnswer;
  els.copyRestored.hidden = answering;
  els.copyMasked.classList.toggle('soft', sent || !answering);
  els.restorePanel.classList.toggle('next', sent && answering && !hasAnswer);

  els.reset.hidden = pending.size === 0 && answering && !hasAnswer && !program?.holds();
  app?.sync();
}

/** The note under the masked text warns while only the rules are running, and otherwise says what comes next */
function updateMaskedNote() {
  const state = models.state(needed);
  // The example comes out the same before the model has arrived
  const warn = !editing && !scanning && state !== 'ready' && !(state === 'loading' && els.source.value === EXAMPLE);
  let note = '';
  if (editing) note = '';
  else if (scanning) note = PAGE.scanning;
  else if (warn && state === 'loading') note = SHARED.loadingNote;
  else if (warn && state === 'failed') note = SHARED.failedNote;
  else if (warn) note = PAGE.modelOffNote;
  else if (sent) note = app ? PAGE.nextInApp : PAGE.nextInChat;
  else note = PAGE.addMissed;
  els.maskedNote.textContent = note;
  els.maskedNote.dataset.warn = String(warn);
  els.maskedNote.hidden = !note;
}

const sameSpans = (a: readonly Span[], b: readonly Span[]) =>
  a.length === b.length && a.every((s, i) => s.start === b[i]!.start && s.end === b[i]!.end && s.type === b[i]!.type);

async function runDetection() {
  const id = ++runId;
  scanDue = false;
  const text = els.source.value;
  setScanning(true);
  needed = languagesFor(text, LANGUAGE);
  // A download that failed is tried again a minute later, as the status says then (modelNotDownloaded)
  void models.load(needed, downloads(needed) ? { again: 60_000 } : {});
  showModelState();
  if (!editing && text !== scanned) drawPreview();
  const found = committed.notOwn(text, await findSpans(text));
  if (id !== runId) return; // a newer scan has started, or the text has changed
  const settled = drawn === text && sameSpans(detected, found);
  // Values still on their way are not there yet, so they go on moving
  const before = new Set(drawn === text ? [...masked()].filter((key) => !waiting.has(key)) : []);
  scanned = text;
  detected = found;
  spans = inParts(text, found, partialTypes);
  setScanning(false);
  // Found the same again, as when the model arrives: what is on screen stays, with any value still moving
  if (!settled) render(before);
}

/** If the model fails, carry on with the rules and say so. */
async function findSpans(text: string): Promise<Span[]> {
  if (!text.trim()) return [];
  const base = [dictionaryDetector(), rules];
  if (text === EXAMPLE && models.state(needed) === 'loading') base.push(exampleNames);
  const ner = models.running?.page;
  if (!ner) return detectAll(text, base);
  const id = runId;
  // detectAll may look at a text twice, and a second look would stop the scan of a newer one
  const fromModel: Detector = { ...ner, detect: async (t) => (id === runId ? ner.detect(t) : []) };
  try {
    return await detectAll(text, [...base, fromModel]);
  } catch (err) {
    console.error(err);
    stopped = true;
    models.fail();
    return detectAll(text, base);
  }
}

/** The tooltip on a found value: what it is, how it was found, and what a click does to every copy of it */
function titleOf(value: string, s: Span, on: boolean): string {
  const kind = KINDS.name(s.type);
  if (scanned === EXAMPLE && s.source === 'user') return SHARED.spanTitle(value, kind, SHARED.example, on);
  return spanTitle(value, kind, s.source, s.score, on);
}

/** The found value that holds the preview's one stop in the tab order */
let rove = 0;

/** Draws the text with its values: a placeholder when masked, the value itself when not */
function drawPreview() {
  const focused = els.preview.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.i : undefined;
  const text = els.source.value;
  els.preview.replaceChildren();
  els.preview.classList.toggle('long', isLong(text));
  drawn = null;
  const count = els.count.textContent;
  els.count.textContent = '';
  if (editing) return;
  if (text !== scanned) {
    // Still being scanned: the text as it is, which cannot be copied yet
    els.preview.textContent = text;
    return;
  }
  drawn = text;
  if (rove >= spans.length) rove = 0;
  let pos = 0;
  spans.forEach((s, i) => {
    const on = masks.get(s.end);
    const key = keyOf(text, s);
    // A value masked in part keeps its start in the text
    const start = on?.start ?? s.start;
    if (start > pos) els.preview.append(text.slice(pos, start));
    const value = text.slice(start, s.end);
    const m = document.createElement('mark');
    if (on && !waiting.has(key)) {
      m.className = 'on';
      m.append(...placeholderParts(on.tag));
    } else {
      m.className = on ? 'held' : 'off';
      m.textContent = value;
    }
    m.dataset.i = String(i);
    m.dataset.twin = text.slice(s.start, s.end);
    m.title = titleOf(value, s, !!on);
    m.tabIndex = i === rove ? 0 : -1;
    m.setAttribute('role', 'button');
    m.setAttribute('aria-pressed', String(!!on));
    els.preview.append(m);
    pos = s.end;
  });
  if (pos < text.length) els.preview.append(text.slice(pos));
  els.count.textContent = spans.length ? SHARED.maskedOf(spans.length, masks.size) : PAGE.nothingFound;
  if (els.count.textContent !== count) pop(els.count);
  if (focused !== undefined) els.preview.querySelector<HTMLElement>(`mark[data-i="${focused}"]`)?.focus();
}

/** The values masked in the text on screen (keyOf) */
const masked = () => new Set(spans.filter((s) => masks.has(s.end)).map((s) => keyOf(scanned, s)));
const markOf = (key: string) =>
  [...els.preview.querySelectorAll<HTMLElement>('mark')].find((m) => keyOf(scanned, spans[Number(m.dataset.i)]!) === key);
const tileOf = (key: string) => [...els.shelf.querySelectorAll<HTMLElement>('.tile')].find((t) => t.dataset.key === key);

/** A value in the mapping: a button that unmasks it, or only kept there when the text on screen does not have it */
function makeTile(tag: string, original: string, key: string | undefined): HTMLLIElement {
  const tile = document.createElement(key === undefined ? 'span' : 'button');
  tile.className = key === undefined ? 'tile kept' : 'tile';
  tile.dataset.tag = tag;
  tile.dataset.twin = original;
  const value = Object.assign(document.createElement('span'), { className: 'tile-value', textContent: original });
  tile.append(value, ' ', Object.assign(document.createElement('small'), { textContent: tag }));
  if (key === undefined) tile.title = PAGE.keptValue(original);
  else {
    (tile as HTMLButtonElement).type = 'button';
    tile.dataset.key = key;
    tile.title = PAGE.maskedValue(original);
  }
  const li = document.createElement('li');
  li.append(tile);
  return li;
}

/** More tiles than this take too long to measure, so they change places at once */
const MOST_GLIDING = 60;

/**
 * Each value next to the placeholder the AI sees. Those of the text on screen are buttons that unmask them.
 * A tile that stays is not made again, so it is never cut off on its way here. A value still on its way has
 * its place ready, so nothing moves aside when it lands.
 */
function drawMapping() {
  const current = new Map<string, string>();
  // Over the last paste of the program, the mapping only shows what was sent
  if (drawn !== null && !program?.recent()) {
    for (const s of spans) {
      const m = masks.get(s.end);
      if (m) current.set(m.tag, keyOf(drawn, s));
    }
  }
  const kept = new Set(committed.entries.map((e) => e.tag));
  const old = new Map([...els.shelf.children].map((li) => [(li as HTMLElement).dataset.is, li as HTMLLIElement]));
  const items = pending.entries
    .filter((e) => current.has(e.tag) || kept.has(e.tag))
    .map((e) => {
      const key = current.get(e.tag);
      const coming = key !== undefined && waiting.has(key);
      // One that was here before stays as it was until its value lands
      const shown = coming && kept.has(e.tag) ? undefined : key;
      const is = JSON.stringify([e.tag, e.original, shown]);
      const li = old.get(is) ?? makeTile(e.tag, e.original, shown);
      li.dataset.is = is;
      li.inert = coming && shown !== undefined;
      return li;
    });
  const stay = new Set(items);
  const settle = old.size <= MOST_GLIDING && placeOf(els.shelf) ? glide(old.values()) : () => {};
  for (const li of old.values()) if (!stay.has(li)) li.remove();
  // Walks along rather than asking for the i-th child, which is counted from the start again after each change
  let at = els.shelf.firstElementChild;
  for (const li of items) {
    if (at === li) at = li.nextElementSibling;
    else els.shelf.insertBefore(li, at);
  }
  settle();
  els.mappingEmpty.hidden = els.shelf.childElementCount > 0;
  els.mappingHint.hidden = !els.shelf.querySelector('button');
}

/**
 * Masks the text with the choices made so far and draws everything that follows from it. With the values
 * that were masked before, the new ones drop from the text into the mapping.
 */
function render(before?: ReadonlySet<string>) {
  stopDropping();
  // Values still on their way back belong to the mapping as it was: show the answer as it is now
  stopReturning();
  landed = Infinity;
  waiting = new Set();
  pending = committed.clone();
  spans = inParts(scanned, detected, partialTypes);
  const result = mask(scanned, spans.filter((s) => isOn(scanned, s)), pending, { partial: partialTypes });
  maskedText = result.masked;
  masks = new Map(result.spans.map((s) => [s.end, s]));
  const fresh = before && !editing ? [...masked()].filter((key) => !before.has(key)) : [];
  if (fresh.length > 0 && !calm() && !isLong(scanned) && placeOf(els.shelf.parentElement)) {
    waiting = new Set(fresh);
    stopDropping = oneByOne(fresh, 350, drop);
  }
  drawPreview();
  drawMapping();
  drawRestored();
  syncButtons();
}

/** Moves values from the text into the mapping */
function drop(keys: readonly string[]) {
  const from = keys.map((key) => placeOf(markOf(key)));
  for (const key of keys) waiting.delete(key);
  closeOn(new Set(keys));
  drawMapping();
  app?.sync();
  keys.forEach((key, i) => flyIn(tileOf(key), from[i]!, 3, Math.min(i * 30, 300)));
}

/** The brackets close on these values in the text. Only their marks change, so the others are not cut off. */
function closeOn(keys: ReadonlySet<string>) {
  for (const m of els.preview.querySelectorAll<HTMLElement>('mark')) {
    const s = spans[Number(m.dataset.i)];
    const on = s && masks.get(s.end);
    if (!on || !keys.has(keyOf(scanned, s))) continue;
    m.className = 'on fresh';
    m.replaceChildren(...placeholderParts(on.tag));
  }
}

/** Turns masking of a value on or off, for every copy of it in the text */
function toggle(s: Span) {
  const key = keyOf(scanned, s);
  const on = isOn(scanned, s);
  // In a long text nothing flies: finding the two places has the browser lay out all of it twice
  const from = isLong(scanned) ? null : placeOf(on ? tileOf(key) : markOf(key));
  overrides.set(key, !on);
  render();
  if (!on) closeOn(new Set([key]));
  if (from) flyIn(on ? markOf(key) : tileOf(key), from, on ? -3 : 3);
}

/** Shows the text with its values masked, in place of the box it was written in */
function showMasked() {
  if (!els.source.value.trim()) {
    els.source.focus();
    return;
  }
  editing = false;
  sent = false;
  updateMaskedNote();
  if (scanDue || (!scanning && scanned !== els.source.value)) void runDetection();
  else if (scanning) {
    drawPreview(); // the scan under way draws the rest
    syncButtons();
  } else render(new Set());
}

/** Back to the box. The example is only there to look at, so the box starts empty after it. */
function editSource() {
  if (els.source.value === EXAMPLE) return clearSource();
  editing = true;
  setPicked('');
  updateMaskedNote();
  render();
  els.source.focus();
}

/** Puts a text in the panel and shows it masked */
function takeText(text: string) {
  forget();
  els.source.value = text;
  scanDue = true;
  showMasked();
}

function clearSource() {
  els.source.value = '';
  editing = true;
  sent = false;
  setPicked('');
  noteSource('');
  noteFile('');
  void runDetection();
  els.source.focus();
}

/** Whether text holds Hahoe's placeholders, in any language, as an AI answer to masked text does */
const holdsPlaceholders = (text: string) => restorations(text, new MaskSession(PACK)).unknown.length > 0;

/**
 * Whether shared text is an AI answer. A text of the user's own may hold the same forms, such as [URL1] for a source:
 * with none of them in the mapping and personal data in the text, it is taken for one to mask. So is one that has a
 * made-up name of the mapping in it, which may as well be a real person.
 */
async function isAnswer(text: string): Promise<boolean> {
  const marked = holdsPlaceholders(text);
  if (!marked && committed.standInsIn(text).length === 0) return false;
  if (marked && restorations(text, committed).found.length > 0) return true;
  const found = committed.notOwn(text, await detectAll(text, [dictionaryDetector(), rules]));
  return !found.some((s) => enabledTypes.has(s.type));
}

/** Draws the answer with the original values back in their places, and a particle that had to change marked */
function drawRestored() {
  const answer = els.answer.value;
  els.restored.replaceChildren();
  returning = [];
  els.restoredCount.textContent = '';
  els.restoreNote.textContent = '';
  const { found, unknown } = restorations(answer, pending);
  els.answerTitle.textContent = answering || raw || !found.length ? SHARED.aiAnswer : SHARED.restoredAnswer;
  els.rawAnswer.textContent = raw ? PAGE.showRestored : PAGE.showRaw;
  if (els.copyRestored.textContent !== SHARED.copied) els.copyRestored.textContent = found.length ? PAGE.copyRestored : PAGE.copyAnswer;
  restoredText = '';
  if (!answering) {
    let pos = 0;
    found.forEach((r, i) => {
      const between = answer.slice(pos, r.start);
      restoredText += between + r.text;
      if (!raw) {
        const nodes = i < landed ? restoredParts(r) : waitingParts(r.written, answer.slice(r.start + r.written.length, r.end));
        els.restored.append(between, ...nodes);
        if (i >= landed) returning.push({ nodes, value: r });
      }
      pos = r.end;
    });
    restoredText += answer.slice(pos);
    els.restored.append(raw ? answer : answer.slice(pos));
    els.restored.classList.toggle('long', isLong(answer));

    const left = [...new Set(unknown)];
    let warn = left.length > 0;
    let note = '';
    if (pending.size === 0 && holdsPlaceholders(answer)) {
      // The mapping is gone: the page was opened again, by a share or after the phone closed it
      warn = true;
      note = SHARED.emptyMapping + keepTip();
    } else if (left.length) note = SHARED.leftAsIs(left.join(' '));
    else if (!found.length) note = SHARED.nothingToRestore;
    els.restoreNote.textContent = note;
    els.restoreNote.dataset.warn = String(warn);
    if (found.length && landed >= found.length && !raw) sayRestored(found.length);
  }
  els.restoreNote.hidden = !els.restoreNote.textContent;
}

const sayRestored = (n: number) => (els.restoredCount.textContent = PAGE.restored(n));

const keepTip = () =>
  installed() && !keepOn() ? ' ' + PAGE.keepTip : '';

function restoredParts(r: Restoration): Node[] {
  const value = Object.assign(document.createElement('span'), { className: 'value', textContent: r.value });
  value.dataset.twin = r.value;
  const particle = r.text.slice(r.value.length);
  return particle ? [value, Object.assign(document.createElement('u'), { textContent: particle })] : [value];
}

/** A placeholder whose value has not come back yet, with the particle the AI wrote after it */
function waitingParts(written: string, particle: string): Node[] {
  return [Object.assign(document.createElement('b'), { textContent: written }), document.createTextNode(particle)];
}

/** Shows the answer restored: each value rises from the mapping into its place */
function showRestored() {
  const answer = els.answer.value;
  if (!answer.trim()) {
    els.answer.focus();
    return;
  }
  stopReturning();
  answering = false;
  raw = false;
  const { found } = restorations(answer, pending);
  const moves = found.length > 0 && !calm() && !isLong(answer) && placeOf(els.shelf);
  landed = moves ? 0 : Infinity;
  drawRestored();
  syncButtons();
  if (!moves) return;
  stopReturning = oneByOne(found, 450, (some) => {
    landed += some.length;
    // Only these places change, so the values before them are not cut off. They are taken from the answer as
    // it is now, which may have been drawn again since.
    const values = returning.splice(0, some.length).map(({ nodes, value }) => {
      const parts = restoredParts(value) as HTMLElement[];
      parts[1]?.classList.add('turned');
      (nodes[0] as Element).before(...parts);
      for (const node of nodes) (node as ChildNode).remove();
      return parts[0]!;
    });
    const tiles = new Map([...els.shelf.querySelectorAll('.tile')].map((t) => [t.firstChild!.textContent, t]));
    values.forEach((el, i) => {
      const tile = tiles.get(el.textContent);
      flyIn(el, placeOf(tile), -3, Math.min(i * 30, 300));
      hop(tile);
    });
    if (landed >= found.length) sayRestored(found.length);
  });
}

function newAnswer() {
  stopReturning();
  els.answer.value = '';
  answering = true;
  noteAnswer('');
  drawRestored();
  syncButtons();
  els.answer.focus();
}

/** An answer to try with the example, written with the placeholders its values have now, while all are masked */
function exampleAnswer(): string | null {
  if (editing || scanned !== EXAMPLE) return null;
  const tags = PAGE.exampleValues.map((v) => pending.entries.find((e) => e.original === v && [...masks.values()].some((m) => m.tag === e.tag))?.tag);
  if (tags.some((t) => !t)) return null;
  const [customer, paidTo, sender] = tags;
  return PAGE.exampleAnswer(customer!, paidTo!, sender!);
}

/** Puts another mapping in the place of the fixed one, and keeps what outlasts the page */
function setCommitted(session: MaskSession) {
  forget();
  session.standIns = standInsBox.checked;
  committed = session;
  if (desktop) keepNumbers(session.numbers);
  else saveMapping(session);
}

/** Fixes the mapping behind the masked text once it goes to the AI */
function commitSession() {
  setCommitted(pending.clone());
  sent = true;
  updateMaskedNote();
  drawMapping();
  syncButtons();
}

/** Tells screen readers what just happened. Cleared first, so the same message is read again. */
function announce(message: string) {
  els.announce.textContent = '';
  setTimeout(() => (els.announce.textContent = message), 100);
}

const NOT_COPIED = SHARED.copyFailed;

/** Says that nothing was copied, before any warning already in the note: what was copied earlier is still on the clipboard */
function sayNotCopied(note: HTMLElement) {
  note.textContent = note.dataset.warn === 'true' && note.textContent ? `${NOT_COPIED} ${note.textContent}` : NOT_COPIED;
  note.dataset.warn = 'true';
  note.hidden = false;
  announce(NOT_COPIED);
}

/** Puts a text on the clipboard, and answers whether the browser let it */
async function copy(text: string, button: HTMLButtonElement, done: string): Promise<boolean> {
  let copied = true;
  try {
    await (program ? copyText(text) : navigator.clipboard.writeText(text));
  } catch {
    // The other way to copy would put the text in the clipboard history of Windows
    if (program) return false;
    const box = Object.assign(document.createElement('textarea'), { className: 'sr-only', value: text });
    document.body.append(box);
    box.select();
    copied = document.execCommand('copy');
    box.remove();
    button.focus();
  }
  if (!copied) return false;
  announce(done);
  cheer(button, button === els.copyMasked ? els.preview.querySelectorAll('mark.on') : button === els.copyRestored ? els.restored.querySelectorAll('.value') : []);
  const old = button.textContent;
  if (old === SHARED.copied) return true;
  // The button keeps its width, so the ones beside it stay put
  button.style.minWidth = `${button.offsetWidth}px`;
  button.textContent = SHARED.copied;
  button.classList.add('copied');
  setTimeout(() => {
    button.textContent = old;
    button.classList.remove('copied');
  }, 1200);
  return true;
}

/** A piece of the text the user selected, offered as a word to mask from now on */
function setPicked(word: string) {
  if (word === picked) return;
  picked = word;
  syncButtons();
}

document.addEventListener('selectionchange', () => {
  if (editing || scanning || waiting.size > 0) return setPicked('');
  const s = getSelection();
  const word = s?.rangeCount && els.preview.contains(s.anchorNode) && els.preview.contains(s.focusNode) ? s.toString().trim() : '';
  setPicked(canAdd(word, scanned, spans) ? word : '');
});

/** Whether a selected word can be masked from now on: a comma separates the words in the settings, and nothing found it yet */
function canAdd(word: string, text: string, found: readonly Span[]): boolean {
  if (word.length < 2 || word.length > 30 || /[,，\n]/.test(word) || !text.includes(word)) return false;
  return !found.some((f) => {
    const value = text.slice(f.start, f.end);
    return value.includes(word) || word.includes(value);
  });
}

function alwaysMask(word: string) {
  // Found, but left as it is on the user's word: that word is taken back
  for (const [key, on] of overrides) {
    if (on || !key.endsWith(`\u0000${word}`)) continue;
    overrides.delete(key);
    render();
    if (enabledTypes.has(key.slice(0, key.indexOf('\u0000')))) return;
  }
  els.dictionary.value = [...dictionaryWords().map((w) => w.trim()), word].join(', ');
  syncOptions();
  void runDetection();
}

// Pressing the button must not clear the selection before the click
els.addWord.addEventListener('pointerdown', (e) => e.preventDefault());
els.addWord.addEventListener('click', () => {
  const word = picked;
  getSelection()?.removeAllRanges();
  setPicked('');
  alwaysMask(word);
  announce(SHARED.alwaysAdded(word));
});

/** The program only: whether the words stay on this PC once it ends */
const keepWords = byId<HTMLInputElement>('keep-words');
const typeBoxes = new Map<string, HTMLInputElement>();
const partialBoxes = new Map<string, HTMLInputElement>();
/** Made-up values instead of placeholders, off until the user turns it on */
const standInsBox = Object.assign(document.createElement('input'), { type: 'checkbox' });

/** A box per type that adds it to the set or takes it out */
function typeBox(t: string, set: Set<string>, boxes: Map<string, HTMLInputElement>, text: string) {
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = set.has(t);
  box.addEventListener('change', () => {
    if (box.checked) set.add(t);
    else set.delete(t);
    syncOptions();
    render();
  });
  boxes.set(t, box);
  const lab = document.createElement('label');
  lab.append(box, text);
  return lab;
}

/** One set of boxes per group, so assistive tech reads the group's name with each box */
function typeGroup(title: string, labels: HTMLElement[], wide = false) {
  const group = document.createElement('fieldset');
  group.className = 'type-group';
  const legend = document.createElement('legend');
  legend.textContent = title;
  const grid = document.createElement('div');
  grid.className = wide ? 'type-grid wide' : 'type-grid';
  grid.append(...labels);
  group.append(legend, grid);
  return group;
}

function buildTypeOptions() {
  for (const [title, types] of KINDS.groups) {
    const group = typeGroup(title, types.map((t) => typeBox(t, enabledTypes, typeBoxes, KINDS.name(t))));
    // In view rather than in a tooltip, which a phone never shows
    const hints = document.createElement('ul');
    hints.className = 'hint type-hints';
    for (const t of types) {
      if (!KINDS.hints[t]) continue;
      const line = document.createElement('li');
      line.textContent = `${KINDS.name(t)}: ${KINDS.hints[t]}`;
      hints.append(line);
    }
    group.append(hints);
    els.types.append(group);
  }
  const partial = typeGroup(SHARED.partial, PARTIAL_TYPES.map((t) => typeBox(t, partialTypes, partialBoxes, KINDS.partial[t]!)), true);
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = KINDS.partialHint;
  partial.append(hint);
  const box = document.createElement('label');
  box.append(standInsBox, SHARED.standInsBox);
  const standIns = typeGroup(SHARED.standIns, [box], true);
  standIns.append(Object.assign(document.createElement('p'), { className: 'hint', textContent: SHARED.standInsHint }));
  standInsBox.addEventListener('change', () => {
    committed.standIns = standInsBox.checked;
    syncOptions();
    render();
  });
  els.types.append(partial, standIns);
}

/** The closed options still say what they hold, and the way back to the defaults shows once they differ */
function syncOptions() {
  if (desktop) keepOptions(enabledTypes, partialTypes, standInsBox.checked, keepWords.checked ? els.dictionary.value : null);
  const on = [...typeBoxes.keys()].filter((t) => enabledTypes.has(t)).length;
  const words = dictionaryWords().length;
  const masked = words ? PAGE.typesAndWords(on, words) : PAGE.types(on);
  els.optionsMeta.textContent = els.useModel.checked ? masked : PAGE.withoutModel(masked);
  els.typesDefault.hidden = !standInsBox.checked && partialTypes.size === 0 && [...typeBoxes.keys()].every((t) => enabledTypes.has(t) === DEFAULT_TYPES.has(t));
  // Masking a type in part means nothing while it is not masked
  for (const [t, box] of partialBoxes) box.disabled = !enabledTypes.has(t);
}

els.typesDefault.addEventListener('click', () => {
  for (const [t, box] of typeBoxes) {
    box.checked = DEFAULT_TYPES.has(t);
    if (box.checked) enabledTypes.add(t);
    else enabledTypes.delete(t);
  }
  for (const box of partialBoxes.values()) box.checked = false;
  partialTypes.clear();
  committed.standIns = standInsBox.checked = false;
  syncOptions();
  render();
  // The button hides itself, so focus goes back to the list it changed
  typeBoxes.values().next().value?.focus();
  announce(SHARED.typesReset);
});

function debounce(fn: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
}

/** The model switch, kept on this device. Only off is stored, since on is the default. */
const MODEL_KEY = 'hahoe-model';

function modelSwitchOn(): boolean {
  try {
    return localStorage.getItem(MODEL_KEY) !== 'off';
  } catch {
    return true;
  }
}

function syncModelHint() {
  els.modelHint.textContent = els.useModel.checked
    ? desktop
      ? PAGE.modelHintProgram + (OFFERED ? ' ' + PAGE.modelsInProgram : '')
      : SHARED.howFound
    : desktop
      ? PAGE.rulesHintProgram
      : PAGE.rulesHint;
}

/** Done once the last text masked for the program went out or was taken back */
let settled = Promise.resolve();

/** Masks a text for the program and fixes the mapping, apart from the text in the panel. Null when it is not `wanted` any more. */
async function maskForShortcut(text: string, wanted = () => true) {
  const begun = starts;
  const current = () => begun === starts;
  const last = settled;
  let settle!: () => void;
  settled = new Promise((done) => (settle = done));
  await last;
  try {
    const masked = await maskNext(text, settle, current, wanted);
    if (!masked) settle();
    return masked;
  } catch (err) {
    settle();
    throw err;
  }
}

/** The user was told that the model for English is not there. From then on a text goes out without it, with a warning each time. */
let toldMissing = false;

/** Gets the models for a text of a shortcut ready. False if the one for English is not there, null if nobody waits for it any more. */
async function readyForShortcut(languages: readonly Finds[], wanted: () => boolean): Promise<boolean | null> {
  // Pressed right after the program opened: the names would be missed without the model. One that failed before is tried
  // once more, since the program cannot be refreshed.
  let done = false;
  const loaded = models.load(languages, { again: 0 }).then(() => void (done = true));
  if (!downloads(languages)) await loaded;
  // Whoever waits for a download goes on to something else after a while, and does not want to wait as long every time
  const end = performance.now() + (toldMissing ? 10_000 : 60_000);
  while (!done && wanted() && performance.now() < end) await Promise.race([loaded, new Promise((r) => setTimeout(r, 200))]);
  if (['ready', 'off'].includes(models.state(languages))) return true;
  if (!wanted()) return null;
  // Without its model nothing is pasted, unless the user turned it off
  const english = models.state(['en']);
  if (!downloads(languages) || english === 'ready') throw new NoModel(PROGRAM.modelNotOpened);
  if (!toldMissing) {
    toldMissing = true;
    throw new NoModel(english === 'failed' ? PROGRAM.notDownloaded : PROGRAM.stillDownloading);
  }
  // Some networks never let it through. The model in the program finds some of the names in English too.
  await models.load(['ko'], { again: 0 });
  if (models.state(['ko']) !== 'ready') throw new NoModel(PROGRAM.modelNotOpened);
  return false;
}

async function maskNext(text: string, settle: () => void, current: () => boolean, wanted: () => boolean) {
  const startedOver = 'Started over while the text was checked';
  const complete = await readyForShortcut(languagesFor(text, LANGUAGE), () => current() && wanted());
  if (!current()) throw new Error(startedOver);
  if (complete === null) return null;
  const ner = models.running?.shortcut;
  const found = inParts(text, committed.notOwn(text, await detectAll(text, [dictionaryDetector(), rules, ...(ner ? [ner] : [])])), partialTypes);
  if (!current()) throw new Error(startedOver);
  const before = committed;
  const session = committed.clone();
  const result = mask(text, found.filter((s) => isOn(text, s)), session, { partial: partialTypes });
  setCommitted(session);
  // The text in the panel may have given a number away that is now taken
  render();
  const undo = () => {
    settle();
    // Started over, or a text in the panel was copied since: that mapping stays
    if (committed !== session) return;
    setCommitted(before);
    render();
  };
  const leave = ({ end }: MaskedSpan) => {
    // A value masked in part ends where all of it does
    const key = keyOf(text, found.find((s) => s.end === end)!);
    const before = overrides.get(key);
    overrides.set(key, false);
    return () => {
      // Starting over took every choice back already
      if (current()) void (before === undefined ? overrides.delete(key) : overrides.set(key, before));
    };
  };
  return { source: text, text: result.masked, spans: result.spans, rulesOnly: !ner, withoutEnglish: !complete, keep: settle, undo, leave, current };
}

function restoreForShortcut(text: string) {
  const { found, unknown } = restorations(text, committed);
  let restored = '';
  let pos = 0;
  for (const r of found) {
    restored += text.slice(pos, r.start) + r.text;
    pos = r.end;
  }
  return { text: restored + text.slice(pos), found: found.length, left: unknown.length };
}

els.useModel.addEventListener('change', () => {
  const on = els.useModel.checked;
  try {
    if (on) localStorage.removeItem(MODEL_KEY);
    else localStorage.setItem(MODEL_KEY, 'off');
  } catch {
    // Storage can be blocked; the choice then lasts until the page is closed
  }
  syncModelHint();
  syncOptions();
  models.turn(on);
  if (on) void models.load(needed);
  else void runDetection();
});

const detectSoon = debounce(() => {
  if (scanDue) void runDetection();
}, 200);
const onEdit = () => {
  // A scan under way is of the text before this edit, so its result no longer counts
  runId++;
  scanDue = true;
  sent = false;
  setScanning(true);
  detectSoon();
};
els.source.addEventListener('input', onEdit);
els.dictionary.addEventListener('input', () => {
  syncOptions();
  onEdit();
});
// A text pasted into an empty box, or over all of it, is whole: show it masked at once
for (const [box, show] of [
  [els.source, showMasked],
  [els.answer, showRestored],
] as const) {
  let whole = false;
  box.addEventListener('paste', () => (whole = box.selectionStart === 0 && box.selectionEnd === box.value.length));
  box.addEventListener('input', (e) => {
    if (whole && (e as InputEvent).inputType === 'insertFromPaste') show();
    whole = false;
  });
}
els.showMasked.addEventListener('click', () => {
  showMasked();
  els.copyMasked.focus({ preventScroll: true });
});
els.editSource.addEventListener('click', editSource);
els.clearSource.addEventListener('click', clearSource);
els.example.addEventListener('click', () => {
  noteSource('');
  noteFile('');
  takeText(EXAMPLE);
});
linkTwins();
fillFrom();
els.preview.addEventListener('click', (e) => {
  const m = (e.target as HTMLElement).closest('mark');
  // A click that ends a selection is not a press on the value under it
  if (m && getSelection()?.isCollapsed !== false) toggle(spans[Number(m.dataset.i)]!);
});
els.preview.addEventListener('keydown', (e) => {
  const m = (e.target as HTMLElement).closest('mark');
  if (m && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    toggle(spans[Number(m.dataset.i)]!);
    return;
  }
  const next = stepMark(els.preview, e.target, e.key);
  if (next) {
    e.preventDefault();
    next.focus();
  }
});
// The value focused last keeps the tab stop
els.preview.addEventListener('focusin', (e) => {
  const mark = (e.target as HTMLElement).closest('mark');
  if (!mark) return;
  rove = Number(mark.dataset.i);
  for (const m of els.preview.querySelectorAll('mark')) m.tabIndex = m === mark ? 0 : -1;
});
// Copying by hand gives what is masked too: nothing until the scan is done, and never a value still on its way
els.preview.addEventListener('copy', (e) => {
  e.preventDefault();
  if (scanning || drawn === null) return;
  e.clipboardData?.setData('text/plain', waiting.size > 0 ? maskedText : getSelection()!.toString());
  commitSession();
});
els.copyMasked.addEventListener('click', () => {
  commitSession();
  void copy(maskedText, els.copyMasked, SHARED.maskedCopied).then((ok) => {
    if (ok) return;
    sent = false;
    updateMaskedNote();
    sayNotCopied(els.maskedNote);
    syncButtons();
  });
});
els.shelf.addEventListener('click', (e) => {
  const key = (e.target as HTMLElement).closest<HTMLElement>('button.tile')?.dataset.key;
  const s = key && spans.find((f) => keyOf(scanned, f) === key);
  if (!s) return;
  toggle(s);
  // The tile is gone: focus follows the value into the text, or stays in the app's sheet over it
  markOf(key)?.focus({ preventScroll: true });
  if (document.activeElement === document.body) (els.shelf.querySelector('button') ?? document.querySelector<HTMLElement>('dialog[open] .sheet-close'))?.focus();
});

els.showRestored.addEventListener('click', () => {
  showRestored();
  els.copyRestored.focus({ preventScroll: true });
});
els.newAnswer.addEventListener('click', newAnswer);
els.rawAnswer.addEventListener('click', () => {
  stopReturning();
  landed = Infinity;
  raw = !raw;
  drawRestored();
});
els.exampleAnswer.addEventListener('click', () => {
  els.answer.value = exampleAnswer() ?? '';
  showRestored();
});
els.copyRestored.addEventListener('click', () => {
  // What is copied is the whole answer, so the rest of it shows at once
  if (returning.length > 0) {
    stopReturning();
    landed = Infinity;
    drawRestored();
  }
  void copy(restoredText, els.copyRestored, els.copyRestored.textContent === PAGE.copyAnswer ? SHARED.answerCopied : SHARED.restoredCopied).then((ok) => {
    const failedBefore = els.restoreNote.textContent!.startsWith(NOT_COPIED);
    if (ok && !failedBefore) return;
    // Show the restored answer, which is what the user would select and copy by hand, with its own note
    stopReturning();
    landed = Infinity;
    raw = false;
    drawRestored();
    if (!ok) sayNotCopied(els.restoreNote);
  });
});

/** What the note under the source box says when a file gives no text */
const UNREADABLE: Record<Unreadable, string> = {
  hwp: PAGE.readHwp,
  pdf: PAGE.readPdf,
  doc: PAGE.readDoc,
  broken: SHARED.unreadable,
  'too-big': PAGE.tooBig(MAX_FILE_BYTES / 1024 / 1024),
  unknown: PAGE.readTypes,
};
/** Long texts take the model a while; above this many characters the note says so */
const LONG_TEXT = 20_000;

/** The note under the source box about the file opened last, also read out. Editing the text clears it. */
function noteSource(message: string, warn = false) {
  els.sourceNote.textContent = message;
  els.sourceNote.dataset.warn = String(warn);
  els.sourceNote.hidden = !message;
  els.reading.hidden = true;
  if (message) announce(message);
}

/** How often a file was opened or the text changed, so a file that took long to read does not replace newer text */
let openings = 0;

/** Reads the text of a picture or a PDF, saying how far it is */
async function readPages(file: DocumentFile, current: () => boolean): Promise<Pages> {
  const picture = !file.type?.includes('pdf') && !/\.pdf$/i.test(file.name);
  noteSource((picture ? PAGE.readingPicture : PAGE.readingPdf) + (desktop ? '' : ' ' + PAGE.readingDownload));
  const { open } = await import('./pages');
  return open(file, {
    base: new URL('./', document.baseURI).href,
    blobThreads: desktop,
    // Shown but not read out: it changes every moment
    progress: ({ page, pages, done, total }) => {
      if (!current()) return;
      const at = pages > 1 ? PAGE.pageOf(pages, page + 1) : total ? PAGE.lineOf(total, Math.min(done + 1, total)) : '';
      if (at) els.sourceNote.textContent = PAGE.reading(at);
      els.reading.value = (page + (total ? done / total : 0)) / pages;
      els.reading.hidden = false;
    },
  });
}

/** Reads the text out of a document in this browser and masks it like pasted text */
async function openFile(file: File) {
  forget();
  const opening = ++openings;
  const begun = starts;
  const current = () => begun === starts && opening === openings;
  try {
    if (file.size > MAX_FILE_BYTES) throw new UnreadableFile('too-big');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = { name: file.name, type: file.type, bytes };
    const pages = pagesType(bytes) ? await readPages(doc, current) : undefined;
    const { text } = pages ?? (await textFromFile(doc));
    // Started over meanwhile, or something newer is in the box: nothing from before comes back
    if (!current()) return pages?.close();
    if (!text.trim()) {
      pages?.close();
      return noteSource(pages ? PAGE.noLetters : PAGE.noText, true);
    }
    els.source.value = text;
    setOpened({ ...doc, text: els.source.value, pages });
    noteFile('');
    app?.show('mask');
    takeText(text);
    const long = text.length > LONG_TEXT ? ' ' + PAGE.longText : '';
    const unsure = pages?.kind === 'image' ? ' ' + PAGE.checkLetters : '';
    noteSource(PAGE.textTaken(file.name, text.length.toLocaleString('ko-KR')) + unsure + long);
  } catch (err) {
    if (!(err instanceof UnreadableFile)) console.error(err);
    if (!current()) return;
    if (err instanceof UnreadableFile) noteSource(UNREADABLE[err.reason], true);
    else noteSource(desktop ? PAGE.readFailedProgram : PAGE.readFailed, true);
  }
}

els.openFile.addEventListener('click', () => els.fileInput.click());
els.fileInput.addEventListener('change', () => {
  const file = els.fileInput.files?.[0];
  els.fileInput.value = ''; // so the same file can be opened again
  if (file) void openFile(file);
});
els.source.addEventListener('input', () => {
  forget();
  openings++;
  noteSource('');
  noteFile('');
});

/** The note under the masked text about the file saved last. Editing the text clears it. */
function noteFile(message: string, warn = false) {
  els.fileNote.textContent = message;
  els.fileNote.dataset.warn = String(warn);
  els.fileNote.hidden = !message;
  if (message) announce(message);
}

/** What stayed in a saved file as it was, for the note: "그림 2개와 삽입한 개체 1개" */
function keptAsIs(file: MaskedFile): string {
  const kept = [file.images ? SHARED.pictures(file.images) : '', file.objects ? SHARED.objects(file.objects) : ''];
  return kept.filter(Boolean).join(SHARED.and);
}

/**
 * Saves a copy of the opened file with the values masked as in the masked text. Like copying, it puts
 * the placeholders in the mapping, so the AI's answer about the file can be restored.
 */
async function saveMaskedFile() {
  if (!opened || scanning || saving || scanned !== opened.text) return;
  const text = scanned;
  /** The mapping of the file. The one at hand is made anew when a setting changes during the save. */
  const own = pending.clone();
  const { spans: masked } = mask(text, spans.filter((s) => isOn(text, s)), own, { partial: partialTypes });
  const begun = starts;
  const file = opened;
  const { pages } = file;
  saving = true;
  syncButtons();
  try {
    if (pages) {
      // Reading a picture can go wrong, so the user looks at what goes out, and paints over what was missed
      file.painted ??= [];
      if (!(await reviewPages(pages, masked, file.painted))) return;
    }
    const title = nameText(file.name);
    // The name may be in another language than the text
    const more = languagesFor(title, LANGUAGE).filter((l) => !needed.includes(l));
    if (more.length) await models.load(more);
    const found = inParts(title, await findSpans(title), partialTypes).filter((s) => isOn(title, s));
    const name = maskName(file.name, mask(title, found, own, { partial: partialTypes }).spans);
    const copy = await (pages ? pages.save(name, masked, file.painted) : maskFile({ ...file, name }, text, masked));
    if (begun !== starts) return;
    // Its placeholders join those of the settings as they are now, unless one stands for something else there
    const session = pending.clone();
    const { clashes } = session.adopt(own.toMapping());
    if (opened !== file || els.source.value !== file.text || clashes) return noteFile(PAGE.savedOver, true);
    pending = session;
    commitSession();
    saveFile(copy);
    const kept = keptAsIs(copy);
    if (kept) noteFile(PAGE.fileKept(kept), true);
    else noteFile(app ? PAGE.fileSavedForApp : PAGE.fileSavedForChat);
  } catch (err) {
    if (!(err instanceof UnreadableFile || err instanceof TextChanged)) console.error(err);
    if (err instanceof UnreadableFile) noteFile(UNREADABLE[err.reason], true);
    else noteFile(PAGE.saveFailed, true);
  } finally {
    saving = false;
    // Another file was opened meanwhile, which left this one open for the save
    if (opened !== file) pages?.close();
    syncButtons();
  }
}
els.saveMasked.addEventListener('click', () => void saveMaskedFile());

/** The note under the AI answer about the file restored last. Editing the answer clears it. */
function noteAnswer(message: string, warn = false) {
  els.answerNote.textContent = message;
  els.answerNote.dataset.warn = String(warn);
  els.answerNote.hidden = !message;
  if (message) announce(message);
}

/** Saves a copy of a file the AI made, with its placeholders back to the original values */
async function restoreFromAi(file: File) {
  // The mapping the restore pane uses
  const session = pending;
  if (session.size === 0) return noteAnswer(SHARED.emptyMapping + keepTip(), true);
  const begun = starts;
  const r = await restoreAiFile(file, session);
  if (begun !== starts) return;
  if (r.file) saveFile(r.file);
  noteAnswer(r.note, r.warn);
}

els.restoreFile.addEventListener('click', () => els.restoreInput.click());
els.restoreInput.addEventListener('change', () => {
  const file = els.restoreInput.files?.[0];
  els.restoreInput.value = ''; // so the same file can be restored again
  if (file) void restoreFromAi(file);
});
els.answer.addEventListener('input', () => {
  forget();
  noteAnswer('');
  syncButtons();
});
/** A file dropped anywhere on a panel is taken like one picked with its button */
function takeDrops(panel: HTMLElement, take: (file: File) => void) {
  panel.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    panel.dataset.drop = SHARED.dropHere;
  });
  panel.addEventListener('dragleave', (e) => {
    // Over another part of the panel it is still over the panel
    if (!panel.contains(e.relatedTarget as Node | null)) delete panel.dataset.drop;
  });
  panel.addEventListener('drop', (e) => {
    delete panel.dataset.drop;
    const file = e.dataTransfer?.files[0];
    if (!file) return;
    e.preventDefault();
    take(file);
  });
}
takeDrops(els.maskPanel, (file) => void openFile(file));
takeDrops(els.restorePanel, (file) => void restoreFromAi(file));

/** How often the user started over */
let starts = 0;

/** What starting over took away. It can be brought back for a moment, until something new comes in; then nothing holds it. */
let gone: { committed: MaskSession; overrides: Map<string, boolean>; source: string; editing: boolean; sent: boolean; answer: string; answering: boolean; opened: Opened | null } | null = null;
let forgetTimer: ReturnType<typeof setTimeout> | undefined;

function forget() {
  if (!gone) return;
  clearTimeout(forgetTimer);
  gone.opened?.pages?.close();
  gone = null;
  els.bringBack.hidden = true;
}

function bringBack() {
  if (!gone) return;
  const was = gone;
  // Its file is in use again, so it is not closed
  gone = { ...was, opened: null };
  forget();
  setCommitted(was.committed);
  for (const [key, on] of was.overrides) overrides.set(key, on);
  opened = was.opened;
  els.answer.value = was.answer;
  answering = was.answering;
  landed = Infinity;
  raw = false;
  if (was.editing) {
    els.source.value = was.source;
    editing = true;
    void runDetection();
  } else takeText(was.source);
  sent = was.sent;
  updateMaskedNote();
  render();
  els.reset.focus();
  announce(SHARED.broughtBack);
}

/** Starts over: the text, the mapping and the answer all go */
function resetAll() {
  const fall = dropTiles(els.shelf.querySelectorAll('.tile'));
  forget();
  const was = { committed, overrides: new Map(overrides), source: els.source.value, editing, sent, answer: els.answer.value, answering, opened: saving ? null : opened };
  starts++;
  mappingFile?.cancel();
  if (saving) setOpened(null);
  else opened = null;
  setCommitted(new MaskSession(PACK));
  overrides.clear();
  scanned = '';
  detected = spans = [];
  program?.clear();
  newAnswer();
  clearSource();
  fall();
  if (was.committed.size === 0 && !was.answer.trim() && (!was.source.trim() || was.source === EXAMPLE)) return was.opened?.pages?.close();
  gone = was;
  els.bringBack.hidden = false;
  forgetTimer = setTimeout(forget, BRING_BACK_MS);
}
els.bringBack.addEventListener('click', bringBack);

function closeResetConfirm() {
  els.resetConfirm.hidden = true;
  els.reset.disabled = false;
  els.reset.focus();
}

// Asks first: answers that use the mapping could no longer be restored
els.reset.addEventListener('click', () => {
  if (committed.size === 0) return resetAll();
  els.resetConfirm.hidden = false;
  els.reset.disabled = true;
  els.resetNo.focus();
});
els.resetYes.addEventListener('click', () => {
  els.resetConfirm.hidden = true;
  els.reset.disabled = false;
  resetAll();
  // In the app the box is behind the sheet
  if (document.activeElement !== els.source) document.querySelector<HTMLElement>('dialog[open] .sheet-close')?.focus();
  announce(SHARED.cleared);
});
els.resetNo.addEventListener('click', closeResetConfirm);

mappingFile = setUpMappingFile({
  mapping: () => committed.toMapping(),
  size: () => committed.size,
  adopt(data) {
    const next = committed.clone();
    const result = next.adopt(data);
    // Nothing added can still be made-up names for values that are here
    if (result.clashes === 0) {
      setCommitted(next);
      render();
    }
    return result;
  },
  replace(data) {
    resetAll();
    setCommitted(MaskSession.fromMapping(PACK, data));
    render();
  },
  download: saveFile,
  announce,
});

// Only the installed app offers to keep the mapping; a browser tab keeps it in memory only
els.keepWrap.hidden = !installed();
els.keep.checked = keepOn();
els.keep.addEventListener('change', () => setKeep(els.keep.checked, committed));
els.resetConfirm.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeResetConfirm();
});

/** public/theme.js picked the first theme. The button overrides it and remembers the choice. */
const THEME_KEY = 'hahoe-theme';
const root = document.documentElement;
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
// The tooltip says where the button goes; the pressed state says where the page is
const syncThemeButton = () => {
  const dark = root.dataset.theme === 'dark';
  els.theme.setAttribute('aria-pressed', String(dark));
  els.theme.title = dark ? SHARED.toLight : SHARED.toDark;
};
els.theme.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  fadeOver(() => (root.dataset.theme = next));
  try {
    // Choosing what the system shows means following the system again
    if ((next === 'dark') === systemDark.matches) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
  } catch {
    // Storage can be blocked; the choice then lasts until the page is closed
  }
});
new MutationObserver(syncThemeButton).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
syncThemeButton();

setUpSheet(byId<HTMLDialogElement>('settings-sheet'), byId('open-settings'));
const VISITED = 'hahoe-visited';
setUpLanguageChoice(
  desktop,
  () => {
    const text = els.source.value.trim();
    return (text !== '' && text !== EXAMPLE) || els.answer.value.trim() !== '' || (committed.size > 0 && !keepOn());
  },
  () => {
    // The example comes again in the new language, as on the first visit
    if (!app && els.source.value === EXAMPLE) localStorage.removeItem(VISITED);
    location.reload();
  },
);
if (!app && !desktop) setUpScenes();
offerInstall(byId<HTMLButtonElement>('install'), byId<HTMLButtonElement>('install-end'));

// The command that installs the Windows program
const copyCommand = byId<HTMLButtonElement>('copy-command');
copyCommand.addEventListener('click', async () => {
  if (!(await copy(byId('install-command').textContent!, copyCommand, PAGE.commandCopied))) sayNotCopied(byId('command-note'));
});
if (desktop) {
  if (OFFERED && LANGUAGE === 'en') speakEnglish();
  const { words, standIns } = savedOptions(enabledTypes, partialTypes);
  committed.standIns = standInsBox.checked = standIns;
  els.dictionary.value = words ?? '';
  keepWords.checked = words !== null;
  keepWords.addEventListener('change', syncOptions);
}
buildTypeOptions();
els.useModel.checked = modelSwitchOn();
syncModelHint();
syncOptions();

// The status tip hides on Escape while pointed at or focused, and comes back the next time (WCAG 1.4.13)
const statusWrap = els.status.parentElement!;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && statusWrap.matches(':hover, :focus-within')) statusWrap.dataset.dismissed = '';
});
for (const type of ['mouseleave', 'focusout']) statusWrap.addEventListener(type, () => delete statusWrap.dataset.dismissed);
/** Whether this is the first visit on this device. Only that it happened is stored. */
function firstVisit(): boolean {
  try {
    if (localStorage.getItem(VISITED)) return false;
    localStorage.setItem(VISITED, 'yes');
    return true;
  } catch {
    return false; // Storage can be blocked; then the page never plays the example by itself
  }
}

const fromShare = location.hash === '#shared';
render();
models.turn(els.useModel.checked);
if (els.useModel.checked) void models.load(needed);
else {
  // Still register the service worker, so the page opens offline
  void offlineReady();
  void runDetection();
}
// A first visitor sees the example masked; after that the page opens ready to paste. The app always does.
if (!app && !desktop && !fromShare && firstVisit()) takeText(EXAMPLE);
// Opened by sharing text from another app. An AI answer holding placeholders is restored, any other
// text is masked, and the page shows the result and its copy button.
void sharedText().then(async (text) => {
  if (text === null) return;
  if (await isAnswer(text)) {
    els.answer.value = text;
    app?.show('restore');
    showRestored();
    els.restorePanel.scrollIntoView({ block: 'nearest' });
  } else {
    app?.show('mask');
    takeText(text);
    els.maskPanel.scrollIntoView({ block: 'nearest' });
  }
});
