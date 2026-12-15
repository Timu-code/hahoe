import {
  createDictionaryDetector,
  detectAll,
  mask,
  MaskSession,
  placeholdersIn,
  restore,
  type Detector,
  type Source,
  type Span,
} from '@hahoe/core';
import {
  maskFile,
  MAX_FILE_BYTES,
  restoreFile,
  TextChanged,
  textFromFile,
  UnreadableFile,
  type DocumentFile,
  type MaskedFile,
  type Unreadable,
} from '@hahoe/files';
import {
  createKoRuleDetector,
  DEFAULT_TYPES,
  ko,
  label,
  labels,
  LABELS,
  PARTIAL_HINT,
  PARTIAL_LABELS,
  PARTIAL_TYPES,
  TYPE_GROUPS,
  TYPE_HINTS,
} from '@hahoe/ko';
import { isAppScreen, setUpAppScreen } from './app-screen';
import { offerInstall } from './install';
import { installed, keepOn, savedMapping, saveMapping, setKeep } from './keep';
import { loadModelDetector } from './model-client';
import { offlineReady } from './offline';
import { sharedText } from './share';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const els = {
  status: byId('status'),
  statusTitle: byId('status-title'),
  statusTip: byId('status-tip'),
  source: byId<HTMLTextAreaElement>('source'),
  example: byId<HTMLButtonElement>('example'),
  clearSource: byId<HTMLButtonElement>('clear-source'),
  openFile: byId<HTMLButtonElement>('open-file'),
  fileInput: byId<HTMLInputElement>('file-input'),
  sourceNote: byId('source-note'),
  types: byId('types'),
  typesDefault: byId<HTMLButtonElement>('types-default'),
  optionsMeta: byId('options-meta'),
  useModel: byId<HTMLInputElement>('use-model'),
  modelHint: byId('model-hint'),
  dictionary: byId<HTMLInputElement>('dictionary'),
  count: byId('found-count'),
  preview: byId('preview'),
  masked: byId<HTMLTextAreaElement>('masked'),
  maskedNote: byId('masked-note'),
  copyMasked: byId<HTMLButtonElement>('copy-masked'),
  saveMasked: byId<HTMLButtonElement>('save-masked'),
  fileNote: byId('file-note'),
  answer: byId<HTMLTextAreaElement>('answer'),
  restored: byId<HTMLTextAreaElement>('restored'),
  copyRestored: byId<HTMLButtonElement>('copy-restored'),
  restoreNote: byId('restore-note'),
  restoreFile: byId<HTMLButtonElement>('restore-file'),
  restoreInput: byId<HTMLInputElement>('restore-input'),
  answerNote: byId('answer-note'),
  mappingBody: document.querySelector<HTMLTableSectionElement>('#mapping-table tbody')!,
  mappingEmpty: byId('mapping-empty'),
  reset: byId<HTMLButtonElement>('reset'),
  keepWrap: byId('keep-mapping-wrap'),
  keep: byId<HTMLInputElement>('keep-mapping'),
  resetConfirm: byId('reset-confirm'),
  resetYes: byId<HTMLButtonElement>('reset-yes'),
  resetNo: byId<HTMLButtonElement>('reset-no'),
  theme: byId<HTMLButtonElement>('theme'),
  announce: byId('announce'),
};

/** The installed app on a phone lays the page out as a phone app (src/app-screen.ts) */
const app = isAppScreen() ? setUpAppScreen({ commit: () => commitSession() }) : null;
/** Where the data stays, in the words of a page or of an app */
const here = app ? '이\u00a0기기' : '이\u00a0브라우저';

const EXAMPLE = `안녕하세요, 고객지원팀 이서연입니다.
홍길동 고객님(010-1234-5678, gildong.hong@example.com)께서 3월 12일 주문 건의 환불을 요청하셨습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)
배송지: 서울특별시 마포구 독막로 999 3층
홍길동 고객님께 보낼 안내 메일 초안을 써 주세요.`;

const MASKED_NOTE = els.maskedNote.textContent;

const rules = createKoRuleDetector();
let model: Detector | null = null;
/** Names, addresses and other free-form data are only found while the model is on and ready. */
let modelState: 'loading' | 'ready' | 'failed' | 'off' = 'loading';
/** Stops the model that is loading or running */
let modelStop: AbortController | null = null;
let scanning = false;
/** Mapping fixed when the masked text is copied. The installed app may have kept it (src/keep.ts). */
let committed = MaskSession.fromMapping(ko, savedMapping());
/** Mapping behind the masked text on screen, not yet fixed */
let pending = committed.clone();
/**
 * The text that spans were found in. Drawing always uses this text, never the text box, so offsets
 * cannot slip when the text box has changed and its new scan has not finished yet.
 */
let scanned = '';
let spans: Span[] = [];
/** The file opened last, with the text read from it, which the source box may still hold */
let opened: (DocumentFile & { text: string }) | null = null;
/** A masked copy of it is being made */
let saving = false;
const enabledTypes = new Set(DEFAULT_TYPES);
/** Types masked in part only: none until the user picks them */
const partialTypes = new Set<string>();
/** Per-value on/off choices the user clicked. Key: type + value */
const overrides = new Map<string, boolean>();
let runId = 0;

const keyOf = (text: string, s: Span) => `${s.type}\u0000${text.slice(s.start, s.end)}`;
const isOn = (text: string, s: Span) => overrides.get(keyOf(text, s)) ?? enabledTypes.has(s.type);

/** The status at the top: what is going on in a few words, and in its tip what that means for finding */
function setStatus(title: string, detail: string, state: 'busy' | 'ready' | 'error' | 'off') {
  els.statusTitle.textContent = title;
  els.statusTip.textContent = detail;
  els.status.dataset.state = state;
}

const dictionaryWords = () => els.dictionary.value.split(/[,，\n]/).filter((w) => w.trim());

function dictionaryDetector(): Detector {
  return createDictionaryDetector(dictionaryWords().map((text) => ({ text })));
}

/**
 * While a newer text is being scanned, the masked text on screen belongs to the older one,
 * so hold copying until the scan ends.
 */
function setScanning(on: boolean) {
  scanning = on;
  els.masked.setAttribute('aria-busy', String(on));
  updateMaskedNote();
  syncCopyButtons();
}

/** A copy button works only when its box has text, and the masked text waits for its scan */
function syncCopyButtons() {
  els.copyMasked.disabled = scanning || !els.masked.value;
  els.copyRestored.disabled = !els.restored.value;
  // A file can be saved masked while the source box still holds its text, once that text is scanned
  els.saveMasked.hidden = !opened || els.source.value !== opened.text;
  els.saveMasked.disabled = scanning || saving || scanned !== opened?.text;
  app?.sync();
}

/** The note under the masked text also warns while only the rules are running, once there is text to check */
function updateMaskedNote() {
  const empty = !els.source.value.trim();
  const warn = !scanning && !empty && modelState !== 'ready';
  els.maskedNote.dataset.warn = String(warn);
  if (scanning) els.maskedNote.textContent = '고친 글에서 다시 찾는 중입니다. 끝나면 복사할 수 있습니다.';
  else if (empty) els.maskedNote.textContent = MASKED_NOTE;
  else if (modelState === 'loading') {
    els.maskedNote.textContent = '탐지 모델을 불러오는 중이라 이름·주소 등은 아직 대부분 놓칩니다. 보내기 전에 꼭\u00a0확인하세요.';
  } else if (modelState === 'failed') {
    els.maskedNote.textContent = '탐지 모델 없이 규칙으로만 찾아서 이름·주소 등은 대부분 놓칩니다. 보내기 전에 꼭\u00a0확인하세요.';
  } else if (modelState === 'off') {
    els.maskedNote.textContent = '탐지 모델을 꺼서 이름·주소 등은 대부분 놓칩니다. 보내기 전에 꼭\u00a0확인하세요.';
  } else els.maskedNote.textContent = MASKED_NOTE;
}

async function runDetection() {
  const id = ++runId;
  const text = els.source.value;
  setScanning(true);
  const found = await findSpans(text);
  if (id !== runId) return; // a newer scan has started
  scanned = text;
  spans = found;
  setScanning(false);
  render();
}

/** If the model fails, carry on with the rules and say so. */
async function findSpans(text: string): Promise<Span[]> {
  if (!text.trim()) return [];
  const base = [dictionaryDetector(), rules];
  if (!model) return detectAll(text, base);
  try {
    return await detectAll(text, [...base, model]);
  } catch (err) {
    console.error(err);
    modelStop?.abort();
    model = null;
    modelState = 'failed';
    setStatus('탐지 모델이 멈춤', '규칙으로만 찾습니다. 이름과 주소는 놓칠 수 있으니 보내기 전에 직접 확인하세요. 새로고침하면 다시 불러옵니다.', 'error');
    return detectAll(text, base);
  }
}

/** The tooltip on a found value: what it is, how it was found, and what a click does to every copy of it */
function spanTitle(kind: string, source: Source, score: number, on: boolean): string {
  const how =
    source === 'model'
      ? `탐지 모델이 찾음 (확신도 ${Math.round(score * 100)}%)`
      : source === 'rule'
        ? '규칙으로 찾음'
        : '항상 가릴 말에 넣은 말';
  return `${kind}, ${how}\n누르면 같은 값을 모두 ${on ? '가리지 않습니다' : '가립니다'}`;
}

/**
 * The found value an arrow, Home or End key moves to. The values are one stop in the tab order, so a
 * long text does not take dozens of Tab presses to get past.
 */
function stepMark(root: Element, from: EventTarget | null, key: string): HTMLElement | undefined {
  const marks = [...root.querySelectorAll<HTMLElement>('mark')];
  const at = marks.indexOf(from as HTMLElement);
  if (at < 0) return undefined;
  const steps: Record<string, number> = {
    ArrowRight: at + 1,
    ArrowDown: at + 1,
    ArrowLeft: at - 1,
    ArrowUp: at - 1,
    Home: 0,
    End: marks.length - 1,
  };
  const to = steps[key];
  return to === undefined ? undefined : marks[Math.max(0, Math.min(to, marks.length - 1))];
}

/** The found value that holds the preview's one stop in the tab order */
let rove = 0;

function render() {
  const text = scanned;
  els.preview.replaceChildren();
  let pos = 0;
  let on = 0;
  spans.forEach((s, i) => {
    if (s.start > pos) els.preview.append(text.slice(pos, s.start));
    const active = isOn(text, s);
    const m = document.createElement('mark');
    m.className = active ? 'on' : 'off';
    m.textContent = text.slice(s.start, s.end);
    m.dataset.i = String(i);
    m.dataset.label = label(s.type);
    m.title = spanTitle(label(s.type), s.source, s.score, active);
    m.tabIndex = i === rove ? 0 : -1;
    m.setAttribute('role', 'button');
    m.setAttribute('aria-pressed', String(active));
    els.preview.append(m);
    pos = s.end;
    if (active) on++;
  });
  if (pos < text.length) els.preview.append(text.slice(pos));
  // A new text with fewer values: the first one takes the tab stop
  if (rove >= spans.length && spans.length) {
    rove = 0;
    els.preview.querySelector<HTMLElement>('mark')!.tabIndex = 0;
  }
  els.count.textContent = spans.length ? `${spans.length}곳 중 ${on}곳 가림` : '';

  pending = committed.clone();
  els.masked.value = mask(text, spans.filter((s) => isOn(text, s)), pending, { partial: partialTypes }).masked;
  renderRestore();
}

/** Names Hahoe writes in placeholders, in any language and lowercased as placeholdersIn() gives them ([이름1], [NAME1], [비공개1]) */
const ourLabels = new Set([...Object.keys(LABELS), 'CUSTOM'].flatMap((t) => labels(t)).map((l) => l.toLowerCase()));
/** Whether text holds Hahoe's placeholders, as an AI answer to masked text does */
const holdsPlaceholders = (text: string) =>
  [...placeholdersIn(text)].some((p) => ourLabels.has(p.replace(/\d+$/, '')));

function renderRestore() {
  const answer = els.answer.value;
  // Before the first copy, restore with the mapping shown on screen
  const session = committed.size > 0 ? committed : pending;
  const r = restore(answer, session);
  els.restored.value = r.text;
  // How many were restored, and the placeholders left as they were
  const unknown = [...new Set(r.unknown)];
  const done = r.restored > 0 ? `${r.restored}곳을 되돌렸습니다.` : '되돌릴 자리표시자가 없습니다.';
  let warn = unknown.length > 0;
  if (!answer) els.restoreNote.textContent = '';
  else if (session.size === 0 && holdsPlaceholders(answer)) {
    // The mapping is gone: the page was opened again, by a share or after the phone closed it
    warn = true;
    els.restoreNote.textContent =
      '대응표가 비어 있어 되돌리지 못했습니다.' +
      (installed() && !keepOn() ? ' 대응표 아래의 "앱을 오가도 대응표 유지"를 켜 두면 AI 앱에 다녀와도 되돌릴 수 있습니다.' : '');
  } else if (unknown.length) {
    els.restoreNote.textContent = `${r.restored > 0 ? `${done} ` : ''}대응표에 없는 자리표시자는 그대로 두었습니다: ${unknown.join(' ')}`;
  } else els.restoreNote.textContent = done;
  els.restoreNote.dataset.warn = String(warn);
  syncCopyButtons();
}

function renderMapping() {
  els.mappingBody.replaceChildren(
    ...committed.entries.map((e) => {
      const tr = document.createElement('tr');
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = e.tag;
      for (const v of [tag, e.original]) {
        const td = document.createElement('td');
        td.append(v);
        tr.append(td);
      }
      return tr;
    }),
  );
  els.mappingEmpty.hidden = committed.size > 0;
  app?.sync();
}

function commitSession() {
  committed = pending;
  pending = committed.clone();
  saveMapping(committed.toMapping());
  renderMapping();
  renderRestore();
}

/** Tells screen readers what just happened. Cleared first, so the same message is read again. */
function announce(message: string) {
  els.announce.textContent = '';
  setTimeout(() => (els.announce.textContent = message), 100);
}

async function copy(textarea: HTMLTextAreaElement, button: HTMLButtonElement, done: string) {
  try {
    await navigator.clipboard.writeText(textarea.value);
  } catch {
    textarea.select();
    document.execCommand('copy');
  }
  const old = button.textContent;
  button.textContent = '복사됨';
  setTimeout(() => (button.textContent = old), 1200);
  announce(done);
}

function toggleSpan(target: EventTarget | null) {
  const mark = (target as HTMLElement | null)?.closest('mark');
  const s = mark ? spans[Number(mark.dataset.i)] : undefined;
  if (!s) return;
  const text = scanned;
  overrides.set(keyOf(text, s), !isOn(text, s));
  render();
  els.preview.querySelector<HTMLElement>(`mark[data-i="${mark!.dataset.i}"]`)?.focus();
}

const typeBoxes = new Map<string, HTMLInputElement>();
const partialBoxes = new Map<string, HTMLInputElement>();

/** A box per type that adds it to the set or takes it out */
function typeBox(t: string, set: Set<string>, boxes: Map<string, HTMLInputElement>, text: string, hint?: string) {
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
  if (hint) lab.title = hint;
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
  for (const [title, types] of TYPE_GROUPS) {
    els.types.append(typeGroup(title, types.map((t) => typeBox(t, enabledTypes, typeBoxes, label(t), TYPE_HINTS[t]))));
  }
  const partial = typeGroup('일부만 가리기', PARTIAL_TYPES.map((t) => typeBox(t, partialTypes, partialBoxes, PARTIAL_LABELS[t]!)), true);
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = PARTIAL_HINT;
  partial.append(hint);
  els.types.append(partial);
}

/** The closed options still say what they hold, and the way back to the defaults shows once they differ */
function syncOptions() {
  const on = [...typeBoxes.keys()].filter((t) => enabledTypes.has(t)).length;
  const words = dictionaryWords().length;
  const masked = words ? `${on}종류와 말 ${words}개 가림` : `${on}종류 가림`;
  els.optionsMeta.textContent = els.useModel.checked ? masked : `${masked}, 탐지 모델 끔`;
  els.typesDefault.hidden = partialTypes.size === 0 && [...typeBoxes.keys()].every((t) => enabledTypes.has(t) === DEFAULT_TYPES.has(t));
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
  syncOptions();
  render();
  // The button hides itself, so focus goes back to the list it changed
  typeBoxes.values().next().value?.focus();
  announce('가릴 종류를 기본값으로 되돌렸습니다');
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
    ? '전화번호처럼 형식이 정해진 값은 규칙으로, 이름과 주소는 탐지 모델로 찾습니다.'
    : '규칙으로만 찾아서 탐지 모델(14.7MB)을 받지 않고 메모리도 덜 쓰지만, 이름과 주소는 대부분 놓칩니다. 보내기 전에 직접 확인하세요.';
}

/** The model runs in a worker (about 500 KB of transformers.js), so the rules find matches in the meantime. */
async function loadModel() {
  const stop = new AbortController();
  modelStop = stop;
  modelState = 'loading';
  setStatus('탐지 모델 준비 중', `처음 한\u00a0번은 탐지 모델(14.7MB)을 받아 ${here}에 저장합니다. 그동안에도 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 규칙으로 가리고, 이름과 주소는 탐지 모델이 준비되면 찾습니다.`, 'busy');
  updateMaskedNote();
  try {
    // The service worker saves the model as the page loads it, so it must control the page first
    const offline = await offlineReady();
    // No progress callback: with one, transformers.js 4 requests every model file once more to size the
    // total, and without a service worker that downloads the model twice.
    const loaded = await loadModelDetector({ base: new URL('./', document.baseURI).href, browserCache: !offline }, stop.signal);
    model = loaded;
    modelState = 'ready';
    setStatus('준비됨', `전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 규칙으로, 이름과 주소처럼 문맥을 봐야 하는 값은 탐지 모델로 찾습니다. 모두 ${here} 안에서 처리합니다.`, 'ready');
    void runDetection();
  } catch (err) {
    if (stop.signal.aborted) return; // turned off while loading
    console.error(err);
    modelState = 'failed';
    setStatus('탐지 모델을 불러오지 못함', '규칙으로만 찾습니다. 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 그대로 가리지만 이름과 주소는 놓칠 수 있으니, 보내기 전에 직접 확인하세요. 새로고침하면 다시 불러옵니다.', 'error');
    updateMaskedNote();
  }
}

/** Stop the model and free its memory. The rules keep finding what has a fixed form. */
function stopModel() {
  modelStop?.abort();
  modelStop = null;
  model = null;
  modelState = 'off';
  setStatus('탐지 모델 꺼 둠', '전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값을 규칙으로 가립니다. 이름과 주소는 대부분 놓치니 보내기 전에 직접 확인하세요.', 'off');
  void runDetection();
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
  if (on) void loadModel();
  else stopModel();
});

const detectSoon = debounce(() => void runDetection(), 200);
const onEdit = () => {
  setScanning(true);
  detectSoon();
};
els.source.addEventListener('input', onEdit);
els.dictionary.addEventListener('input', () => {
  syncOptions();
  onEdit();
});
els.answer.addEventListener('input', renderRestore);
els.preview.addEventListener('click', (e) => toggleSpan(e.target));
els.preview.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    toggleSpan(e.target);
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
els.copyMasked.addEventListener('click', () => {
  commitSession();
  void copy(els.masked, els.copyMasked, '가린 글을 복사했습니다');
});
els.masked.addEventListener('copy', commitSession);
els.copyRestored.addEventListener('click', () => void copy(els.restored, els.copyRestored, '되돌린 답변을 복사했습니다'));
els.example.addEventListener('click', () => {
  els.source.value = EXAMPLE;
  noteSource('');
  noteFile('');
  void runDetection();
});
els.clearSource.addEventListener('click', () => {
  els.source.value = '';
  noteSource('');
  noteFile('');
  void runDetection();
});

/** What the note under the source box says when a file gives no text */
const UNREADABLE: Record<Unreadable, string> = {
  hwp: 'HWP 파일은 아직 읽지 못합니다. 한글에서 HWPX로 저장해 열거나, 글을 복사해 붙여넣으세요.',
  pdf: 'PDF 파일은 아직 읽지 못합니다. 글을 복사해 붙여넣으세요.',
  doc: '예전 Word 파일(DOC)은 읽지 못합니다. Word에서 DOCX로 저장해 여세요.',
  broken: '파일을 읽지 못했습니다. 암호가 걸렸거나 손상된 파일일 수 있습니다.',
  'too-big': `파일이 너무 큽니다. ${MAX_FILE_BYTES / 1024 / 1024}MB까지 열 수 있습니다.`,
  unknown: 'DOCX, HWPX, 텍스트 파일만 열 수 있습니다.',
};
/** Long texts take the model a while; above this many characters the note says so */
const LONG_TEXT = 20_000;

/** The note under the source box about the file opened last, also read out. Editing the text clears it. */
function noteSource(message: string, warn = false) {
  els.sourceNote.textContent = message;
  els.sourceNote.dataset.warn = String(warn);
  els.sourceNote.hidden = !message;
  if (message) announce(message);
}

/** Reads the text out of a document in this browser and masks it like pasted text */
async function openFile(file: File) {
  try {
    if (file.size > MAX_FILE_BYTES) throw new UnreadableFile('too-big');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { text } = await textFromFile({ name: file.name, type: file.type, bytes });
    if (!text.trim()) return noteSource('꺼낼 글이 없습니다. 글자 대신 그림으로 된 문서일 수 있습니다.', true);
    els.source.value = text;
    opened = { name: file.name, type: file.type, bytes, text: els.source.value };
    noteFile('');
    app?.show('mask');
    void runDetection();
    const long = text.length > LONG_TEXT ? ' 글이 길어 찾는 데 시간이 걸립니다.' : '';
    noteSource(`${file.name}에서 글 ${text.length.toLocaleString('ko-KR')}자를 꺼냈습니다.${long}`);
  } catch (err) {
    if (!(err instanceof UnreadableFile)) console.error(err);
    noteSource(UNREADABLE[err instanceof UnreadableFile ? err.reason : 'broken'], true);
  }
}

els.openFile.addEventListener('click', () => els.fileInput.click());
els.fileInput.addEventListener('change', () => {
  const file = els.fileInput.files?.[0];
  els.fileInput.value = ''; // so the same file can be opened again
  if (file) void openFile(file);
});
els.source.addEventListener('input', () => {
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
  const kept = [file.images ? `그림 ${file.images}개` : '', file.objects ? `삽입한 개체 ${file.objects}개` : ''];
  return kept.filter(Boolean).join('와 ');
}

function download(file: { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }) {
  const url = URL.createObjectURL(new Blob([file.bytes], { type: file.type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Saves a copy of the opened file with the values masked as in the masked text. Like copying, it puts
 * the placeholders in the mapping, so the AI's answer about the file can be restored.
 */
async function saveMaskedFile() {
  if (!opened || scanning || saving || scanned !== opened.text) return;
  const text = scanned;
  const { spans: masked } = mask(text, spans.filter((s) => isOn(text, s)), pending, { partial: partialTypes });
  saving = true;
  syncCopyButtons();
  try {
    const file = await maskFile(opened, text, masked);
    commitSession();
    download(file);
    const kept = keptAsIs(file);
    if (kept) noteFile(`가린 파일을 저장했습니다. ${kept}는 그대로 들어 있어 그 안의 개인정보는 가리지 못했습니다. 보내기 전에 확인하세요.`, true);
    else noteFile(`가린 파일을 저장했습니다. ${app ? 'AI 앱에' : 'AI 채팅에'} 이\u00a0파일을 올리세요.`);
  } catch (err) {
    if (!(err instanceof UnreadableFile || err instanceof TextChanged)) console.error(err);
    if (err instanceof UnreadableFile) noteFile(UNREADABLE[err.reason], true);
    else noteFile('파일을 저장하지 못했습니다. 가린 글을 복사해 쓰세요.', true);
  } finally {
    saving = false;
    syncCopyButtons();
  }
}
els.saveMasked.addEventListener('click', () => void saveMaskedFile());

/** What the note under the AI answer says when a file cannot be restored */
const UNRESTORABLE: Record<Unreadable, string> = {
  pdf: 'PDF 파일은 되돌리지 못합니다. AI에게 DOCX 파일로 만들어 달라고 하세요.',
  hwp: 'HWP 파일은 되돌리지 못합니다. 한글에서 HWPX로 저장해 여세요.',
  doc: '예전 Word 파일(DOC)은 되돌리지 못합니다. Word에서 DOCX로 저장해 여세요.',
  broken: UNREADABLE.broken,
  'too-big': UNREADABLE['too-big'],
  unknown: 'DOCX, XLSX, PPTX, HWPX, 텍스트 파일만 되돌릴 수 있습니다.',
};

/** The note under the AI answer about the file restored last. Editing the answer clears it. */
function noteAnswer(message: string, warn = false) {
  els.answerNote.textContent = message;
  els.answerNote.dataset.warn = String(warn);
  els.answerNote.hidden = !message;
  if (message) announce(message);
}

/** Saves a copy of a file the AI made, with its placeholders back to the original values */
async function restoreAiFile(file: File) {
  // The mapping the restore pane uses
  const session = committed.size > 0 ? committed : pending;
  try {
    if (file.size > MAX_FILE_BYTES) throw new UnreadableFile('too-big');
    if (session.size === 0) {
      const keep = installed() && !keepOn() ? ' 대응표 아래의 "앱을 오가도 대응표 유지"를 켜 두면 AI 앱에 다녀와도 되돌릴 수 있습니다.' : '';
      return noteAnswer(`대응표가 비어 있어 되돌리지 못했습니다.${keep}`, true);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const restored = await restoreFile({ name: file.name, type: file.type, bytes }, session);
    const unknown = restored.unknown.length ? ` 대응표에 없는 자리표시자는 그대로 두었습니다: ${restored.unknown.join(' ')}` : '';
    if (!restored.restored) return noteAnswer(`${file.name}에 되돌릴 자리표시자가 없습니다.${unknown}`, true);
    download(restored);
    noteAnswer(`${file.name}의 자리표시자 ${restored.restored}곳을 되돌려 저장했습니다.${unknown}`, unknown !== '');
  } catch (err) {
    if (!(err instanceof UnreadableFile)) console.error(err);
    noteAnswer(UNRESTORABLE[err instanceof UnreadableFile ? err.reason : 'broken'], true);
  }
}

els.restoreFile.addEventListener('click', () => els.restoreInput.click());
els.restoreInput.addEventListener('change', () => {
  const file = els.restoreInput.files?.[0];
  els.restoreInput.value = ''; // so the same file can be restored again
  if (file) void restoreAiFile(file);
});
els.answer.addEventListener('input', () => noteAnswer(''));
// A file dropped on the answer box is restored like one picked with the button
els.answer.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  els.answer.dataset.drop = '';
});
for (const type of ['dragleave', 'dragend']) els.answer.addEventListener(type, () => delete els.answer.dataset.drop);
els.answer.addEventListener('drop', (e) => {
  delete els.answer.dataset.drop;
  const file = e.dataTransfer?.files[0];
  if (!file) return;
  e.preventDefault();
  void restoreAiFile(file);
});
// A file dropped on the source box opens like one picked with the button
els.source.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  els.source.dataset.drop = '';
});
for (const type of ['dragleave', 'dragend']) els.source.addEventListener(type, () => delete els.source.dataset.drop);
els.source.addEventListener('drop', (e) => {
  delete els.source.dataset.drop;
  const file = e.dataTransfer?.files[0];
  if (!file) return;
  e.preventDefault();
  void openFile(file);
});
function resetMapping() {
  committed = new MaskSession(ko);
  saveMapping(committed.toMapping());
  overrides.clear();
  els.answer.value = '';
  noteAnswer('');
  render();
  renderMapping();
}

function closeResetConfirm() {
  els.resetConfirm.hidden = true;
  els.reset.disabled = false;
  els.reset.focus();
}

// Asks first: answers that use the mapping could no longer be restored
els.reset.addEventListener('click', () => {
  if (committed.size === 0) return resetMapping();
  els.resetConfirm.hidden = false;
  els.reset.disabled = true;
  els.resetNo.focus();
});
els.resetYes.addEventListener('click', () => {
  resetMapping();
  closeResetConfirm();
  announce('대응표를 지웠습니다');
});
els.resetNo.addEventListener('click', closeResetConfirm);

// Only the installed app offers to keep the mapping; a browser tab keeps it in memory only
els.keepWrap.hidden = !installed();
els.keep.checked = keepOn();
els.keep.addEventListener('change', () => setKeep(els.keep.checked, committed.toMapping()));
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
  els.theme.title = dark ? '밝은 화면으로 바꾸기' : '어두운 화면으로 바꾸기';
};
els.theme.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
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

offerInstall(byId<HTMLButtonElement>('install'));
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
renderMapping();
updateMaskedNote();
syncCopyButtons();
if (els.useModel.checked) void loadModel();
else {
  // Still register the service worker, so the page opens offline
  void offlineReady();
  stopModel();
}
// Opened by sharing text from another app. An AI answer holding placeholders is restored, any other
// text is masked, and the page shows the result and its copy button.
void sharedText().then((text) => {
  if (text === null) return;
  if (holdsPlaceholders(text)) {
    els.answer.value = text;
    app?.show('restore');
    renderRestore();
    els.restored.closest('section')!.scrollIntoView({ block: 'start' });
  } else {
    els.source.value = text;
    app?.show('mask');
    void runDetection();
    els.masked.closest('section')!.scrollIntoView({ block: 'start' });
  }
});
