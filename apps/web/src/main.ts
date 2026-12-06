import './style.css';
import {
  createDictionaryDetector,
  detectAll,
  mask,
  MaskSession,
  restore,
  type Detector,
  type Span,
} from '@hahoe/core';
import { createKoRuleDetector, DEFAULT_TYPES, ko, label, TIERS } from '@hahoe/ko';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const els = {
  status: byId('status'),
  source: byId<HTMLTextAreaElement>('source'),
  example: byId<HTMLButtonElement>('example'),
  clearSource: byId<HTMLButtonElement>('clear-source'),
  types: byId('types'),
  dictionary: byId<HTMLInputElement>('dictionary'),
  count: byId('found-count'),
  preview: byId('preview'),
  masked: byId<HTMLTextAreaElement>('masked'),
  copyMasked: byId<HTMLButtonElement>('copy-masked'),
  answer: byId<HTMLTextAreaElement>('answer'),
  restored: byId<HTMLTextAreaElement>('restored'),
  copyRestored: byId<HTMLButtonElement>('copy-restored'),
  restoreNote: byId('restore-note'),
  mappingBody: document.querySelector<HTMLTableSectionElement>('#mapping-table tbody')!,
  mappingEmpty: byId('mapping-empty'),
  reset: byId<HTMLButtonElement>('reset'),
};

const EXAMPLE = `안녕하세요, 고객지원팀 이서연입니다.
홍길동 고객님(010-1234-5678, gildong.hong@example.com)께서 3월 12일 주문 건의 환불을 요청하셨습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)
배송지: 서울특별시 마포구 독막로 999 3층
홍길동 고객님께 보낼 안내 메일 초안을 써 주세요.`;

const SOURCE_NAME = { user: '직접 등록', rule: '규칙', model: '모델' } as const;

const rules = createKoRuleDetector();
let model: Detector | null = null;
/** Mapping fixed when the masked text is copied */
let committed = new MaskSession(ko);
/** Mapping behind the masked text on screen, not yet fixed */
let pending = committed.clone();
let spans: Span[] = [];
const enabledTypes = new Set(DEFAULT_TYPES);
/** Per-value on/off choices the user clicked. Key: type + value */
const overrides = new Map<string, boolean>();
let runId = 0;

const keyOf = (text: string, s: Span) => `${s.type}\u0000${text.slice(s.start, s.end)}`;
const isOn = (text: string, s: Span) => overrides.get(keyOf(text, s)) ?? enabledTypes.has(s.type);

function setStatus(text: string, state: 'busy' | 'ready' | 'error') {
  els.status.textContent = text;
  els.status.dataset.state = state;
}

function dictionaryDetector(): Detector {
  const words = els.dictionary.value.split(/[,，\n]/).map((text) => ({ text }));
  return createDictionaryDetector(words);
}

async function runDetection() {
  const id = ++runId;
  const text = els.source.value;
  const detectors = [dictionaryDetector(), rules, ...(model ? [model] : [])];
  const found = text.trim() ? await detectAll(text, detectors) : [];
  if (id !== runId) return; // the input changed in the meantime
  spans = found;
  render();
}

function render() {
  const text = els.source.value;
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
    m.title = `${label(s.type)} · ${SOURCE_NAME[s.source]} ${Math.round(s.score * 100)}% · 눌러서 ${active ? '가리지 않기' : '가리기'}`;
    m.tabIndex = 0;
    m.setAttribute('role', 'button');
    m.setAttribute('aria-pressed', String(active));
    els.preview.append(m);
    pos = s.end;
    if (active) on++;
  });
  if (pos < text.length) els.preview.append(text.slice(pos));
  els.count.textContent = spans.length ? `${spans.length}곳 중 ${on}곳 가림` : '';

  pending = committed.clone();
  els.masked.value = mask(text, spans.filter((s) => isOn(text, s)), pending).masked;
  renderRestore();
}

function renderRestore() {
  const answer = els.answer.value;
  // Before the first copy, restore with the mapping shown on screen
  const session = committed.size > 0 ? committed : pending;
  const r = restore(answer, session);
  els.restored.value = r.text;
  if (!answer) els.restoreNote.textContent = '';
  else if (r.unknown.length) {
    els.restoreNote.textContent = `대응표에 없는 자리표시자는 그대로 두었습니다: ${[...new Set(r.unknown)].join(' ')}`;
  } else els.restoreNote.textContent = `${r.restored}곳을 되돌렸습니다.`;
}

function renderMapping() {
  els.mappingBody.replaceChildren(
    ...committed.entries.map((e) => {
      const tr = document.createElement('tr');
      for (const v of [e.tag, e.original, label(e.type)]) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.append(td);
      }
      return tr;
    }),
  );
  els.mappingEmpty.hidden = committed.size > 0;
}

function commitSession() {
  committed = pending;
  pending = committed.clone();
  renderMapping();
  renderRestore();
}

async function copy(textarea: HTMLTextAreaElement, button: HTMLButtonElement) {
  try {
    await navigator.clipboard.writeText(textarea.value);
  } catch {
    textarea.select();
    document.execCommand('copy');
  }
  const old = button.textContent;
  button.textContent = '복사됨';
  setTimeout(() => (button.textContent = old), 1200);
}

function toggleSpan(target: EventTarget | null) {
  const mark = (target as HTMLElement | null)?.closest('mark');
  const s = mark ? spans[Number(mark.dataset.i)] : undefined;
  if (!s) return;
  const text = els.source.value;
  overrides.set(keyOf(text, s), !isOn(text, s));
  render();
  els.preview.querySelector<HTMLElement>(`mark[data-i="${mark!.dataset.i}"]`)?.focus();
}

function buildTypeOptions() {
  const groups: [string, readonly string[]][] = [
    ['그 자체로 사람을 특정하는 정보', TIERS.tier1],
    ['다른 정보와 합치면 사람을 특정하는 정보', [...TIERS.tier2, 'BRN', 'CUSTOM']],
    ['보통은 개인정보로 보지 않는 정보', TIERS.none],
  ];
  for (const [title, types] of groups) {
    const head = document.createElement('div');
    head.className = 'group';
    head.textContent = title;
    els.types.append(head);
    for (const t of types) {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = enabledTypes.has(t);
      box.addEventListener('change', () => {
        if (box.checked) enabledTypes.add(t);
        else enabledTypes.delete(t);
        render();
      });
      const lab = document.createElement('label');
      lab.append(box, label(t));
      els.types.append(lab);
    }
  }
}

function debounce(fn: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
}

/** transformers.js (about 500 KB) loads separately, so the rules can find matches in the meantime. */
async function loadModel() {
  try {
    const [{ env }, { createModelDetector }] = await Promise.all([
      import('@huggingface/transformers'),
      import('@hahoe/ko/model'),
    ]);
    // Load the model and the WASM runtime from this site (no external requests). See npm run fetch-model.
    const base = new URL('./', document.baseURI);
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = new URL('models/', base).href;
    const wasm = env.backends.onnx.wasm!;
    wasm.wasmPaths = new URL('ort/', base).href;
    wasm.numThreads = 1;

    model = await createModelDetector({
      progress: (info) => {
        const p = info as { status?: string; file?: string; progress?: number };
        if (p.status === 'progress' && p.file?.endsWith('.onnx') && p.progress !== undefined) {
          setStatus(`탐지 모델 받는 중 ${Math.round(p.progress)}%`, 'busy');
        }
      },
    });
    setStatus('준비됨 · 규칙과 탐지 모델이 이 기기에서 돌아갑니다', 'ready');
    void runDetection();
  } catch (err) {
    console.error(err);
    setStatus('탐지 모델을 불러오지 못해 규칙으로만 찾습니다', 'error');
  }
}

const detectSoon = debounce(() => void runDetection(), 200);
els.source.addEventListener('input', detectSoon);
els.dictionary.addEventListener('input', detectSoon);
els.answer.addEventListener('input', renderRestore);
els.preview.addEventListener('click', (e) => toggleSpan(e.target));
els.preview.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    toggleSpan(e.target);
  }
});
els.copyMasked.addEventListener('click', () => {
  commitSession();
  void copy(els.masked, els.copyMasked);
});
els.masked.addEventListener('copy', commitSession);
els.copyRestored.addEventListener('click', () => void copy(els.restored, els.copyRestored));
els.example.addEventListener('click', () => {
  els.source.value = EXAMPLE;
  void runDetection();
});
els.clearSource.addEventListener('click', () => {
  els.source.value = '';
  void runDetection();
});
els.reset.addEventListener('click', () => {
  committed = new MaskSession(ko);
  overrides.clear();
  els.answer.value = '';
  render();
  renderMapping();
});

buildTypeOptions();
renderMapping();
setStatus('탐지 모델 준비 중 · 그동안 규칙으로 찾습니다', 'busy');
void loadModel();
