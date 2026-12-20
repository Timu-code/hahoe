/**
 * Side panel logic without the UI, so it can be tested on its own.
 * TypeScript 7 cannot type-check .svelte files (svelte-check needs the TypeScript 5 API), so the
 * component only wires these functions to the screen.
 */
import { mask, MaskSession, restorations, type MaskedSpan, type Source, type Span } from '@hahoe/core';
import { MAX_FILE_BYTES, restoreFile, UnreadableFile, type RestoredFile, type Unreadable } from '@hahoe/files';
import { label } from '@hahoe/ko';

/** off: the user turned the model off in the settings, so only the rules run */
export type ModelState = 'loading' | 'ready' | 'failed' | 'off';

/** Choices are keyed by type and value, so the same value flips everywhere at once. */
export const keyOf = (text: string, s: Span) => `${s.type}\u0000${text.slice(s.start, s.end)}`;

export interface Choices {
  /** Types masked by default */
  enabled: ReadonlySet<string>;
  /** Per-value on/off choices the user clicked, by keyOf */
  overrides: ReadonlyMap<string, boolean>;
  /** Types masked in part only */
  partial?: ReadonlySet<string>;
}

export const isOn = (text: string, s: Span, c: Choices) => c.overrides.get(keyOf(text, s)) ?? c.enabled.has(s.type);

export interface Segment {
  /** As shown: a placeholder for a value that is masked, the text itself for the rest */
  text: string;
  /** Index into spans, for a found value */
  span?: number;
  on?: boolean;
  label?: string;
  /** The original of a found value, without the part left visible */
  value?: string;
}

/** The masked text cut into plain runs and found values, for drawing it. masked: the spans of a Draft. */
export function segments(text: string, spans: readonly Span[], masked: readonly MaskedSpan[]): Segment[] {
  const byEnd = new Map(masked.map((m) => [m.end, m]));
  const out: Segment[] = [];
  let pos = 0;
  spans.forEach((s, i) => {
    if (s.start < pos) return; // overlaps are resolved by detectAll already
    const on = byEnd.get(s.end);
    // A value masked in part keeps its start in the text
    const start = on?.start ?? s.start;
    const value = text.slice(start, s.end);
    if (start > pos) out.push({ text: text.slice(pos, start) });
    out.push({ text: on?.tag ?? value, span: i, on: !!on, label: label(s.type), value });
    pos = s.end;
  });
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

export interface Draft {
  masked: string;
  /** Copy of the committed mapping with this text's placeholders added */
  session: MaskSession;
  /** The values masked, with their placeholders */
  spans: MaskedSpan[];
}

/**
 * Mask with a copy of the committed mapping. Nothing is fixed until the masked text is copied,
 * so a value the user turns off again never keeps a placeholder.
 */
export function maskDraft(text: string, spans: readonly Span[], c: Choices, committed: MaskSession): Draft {
  const session = committed.clone();
  const chosen = spans.filter((s) => isOn(text, s, c));
  return { ...mask(text, chosen, session, { partial: c.partial }), session };
}

/** A run of the restored answer: plain text, or a value put back with the particle that had to change after it */
export interface RestoredPart {
  text: string;
  value?: string;
}

export interface Restored {
  text: string;
  parts: RestoredPart[];
  /** Placeholders restored */
  count: number;
  note: string;
  /** Some placeholders were not in the mapping, so the answer is not fully restored */
  warn: boolean;
}

/**
 * Before the first copy, restore with the draft mapping shown on screen. The note names the placeholders
 * left as they were.
 */
export function restoreAnswer(answer: string, committed: MaskSession, draft: MaskSession): Restored {
  const { found, unknown } = restorations(answer, committed.size > 0 ? committed : draft);
  const parts: RestoredPart[] = [];
  let pos = 0;
  for (const r of found) {
    if (r.start > pos) parts.push({ text: answer.slice(pos, r.start) });
    parts.push({ text: r.text, value: r.value });
    pos = r.end;
  }
  if (pos < answer.length) parts.push({ text: answer.slice(pos) });
  const left = [...new Set(unknown)];
  let note = '';
  if (left.length) note = `대응표에 없는 자리표시자는 그대로 두었습니다: ${left.join(' ')}`;
  else if (answer && !found.length) note = '되돌릴 자리표시자가 없습니다.';
  return { text: parts.map((p) => p.text).join(''), parts, count: found.length, note, warn: left.length > 0 };
}

/**
 * The word the user selected in the masked text, if it can be added to the words always masked: it is in
 * the text, not part of a value already found, and has no comma, which separates those words.
 */
export function missedWord(selected: string, text: string, spans: readonly Span[]): string {
  const word = selected.trim();
  if (word.length < 2 || word.length > 30 || /[,，\n]/.test(word) || !text.includes(word)) return '';
  const found = spans.some((s) => {
    const value = text.slice(s.start, s.end);
    return value.includes(word) || word.includes(value);
  });
  return found ? '' : word;
}

/** The words always masked, as the settings store them, with one more */
export const withWord = (dictionary: string, word: string): string =>
  [...dictionary.split(/[,，\n]/).map((w) => w.trim()).filter(Boolean), word].join(', ');

/** Why a file the AI made could not be restored */
const UNRESTORABLE: Record<Unreadable, string> = {
  pdf: 'PDF 파일은 되돌리지 못합니다. AI에게 DOCX 파일로 만들어 달라고 하세요.',
  hwp: 'HWP 파일은 되돌리지 못합니다. 한글에서 HWPX로 저장해 여세요.',
  doc: '예전 Word 파일(DOC)은 되돌리지 못합니다. Word에서 DOCX로 저장해 여세요.',
  broken: '파일을 읽지 못했습니다. 암호가 걸렸거나 손상된 파일일 수 있습니다.',
  'too-big': `파일이 너무 큽니다. ${MAX_FILE_BYTES / 1024 / 1024}MB까지 열 수 있습니다.`,
  unknown: 'DOCX, XLSX, PPTX, HWPX, 텍스트 파일만 되돌릴 수 있습니다.',
};

/**
 * A copy of a file the AI made, with the values of the mapping back in place of its placeholders, and
 * the note that says how that went. file is there only when something was restored. Like the answer
 * box, it uses the draft mapping before the first copy.
 */
export async function restoreAiFile(
  file: File,
  committed: MaskSession,
  draft: MaskSession,
): Promise<{ note: string; warn: boolean; file?: RestoredFile }> {
  const session = committed.size > 0 ? committed : draft;
  try {
    if (file.size > MAX_FILE_BYTES) throw new UnreadableFile('too-big');
    if (session.size === 0) return { note: '대응표가 비어 있어 되돌리지 못했습니다.', warn: true };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const restored = await restoreFile({ name: file.name, type: file.type, bytes }, session);
    const unknown = restored.unknown.length ? ` 대응표에 없는 자리표시자는 그대로 두었습니다: ${restored.unknown.join(' ')}` : '';
    if (!restored.restored) return { note: `${file.name}에 되돌릴 자리표시자가 없습니다.${unknown}`, warn: true };
    return { note: `${file.name}의 자리표시자 ${restored.restored}곳을 되돌려 저장했습니다.${unknown}`, warn: unknown !== '', file: restored };
  } catch (err) {
    if (!(err instanceof UnreadableFile)) console.error(err);
    return { note: UNRESTORABLE[err instanceof UnreadableFile ? err.reason : 'broken'], warn: true };
  }
}

/** Save a file to the downloads, as a link with the download attribute does */
export function saveFile(file: { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }): void {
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

/** The tooltip on a found value: what it is, how it was found, and what a click does to every copy of it */
export function spanTitle(value: string, kind: string, source: Source, score: number, on: boolean): string {
  const how =
    source === 'model'
      ? `탐지 모델이 찾음 (확신도 ${Math.round(score * 100)}%)`
      : source === 'rule'
        ? '규칙으로 찾음'
        : '항상 가릴 말에 넣은 말';
  return `${value}\n${kind}, ${how}\n누르면 같은 값을 모두 ${on ? '가리지 않습니다' : '가립니다'}`;
}

/** The status at the top of the panel: what is going on in a few words, and in its tip what that means for finding */
export function modelStatus(model: ModelState): { title: string; detail: string; state: 'busy' | 'ready' | 'off' | 'error' } {
  if (model === 'off') return { title: '규칙만 사용', detail: '설정에서 탐지 모델을 껐습니다. 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값을 규칙으로 찾고, 이름과 주소는 대부분 놓칩니다.', state: 'off' };
  if (model === 'ready') return { title: '준비됨', detail: '전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 규칙으로, 이름과 주소처럼 문맥을 봐야 하는 값은 탐지 모델로 찾습니다. 모두 이\u00a0브라우저 안에서 처리합니다.', state: 'ready' };
  if (model === 'failed') return { title: '탐지 모델을 불러오지 못함', detail: '규칙으로만 찾습니다. 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 그대로 가리지만 이름과 주소는 놓칠 수 있으니, 보내기 전에 직접 확인하세요.', state: 'error' };
  return { title: '탐지 모델 준비 중', detail: '지금 붙여넣어도 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 규칙으로 가립니다. 이름과 주소는 탐지 모델이 준비되면 찾습니다.', state: 'busy' };
}

/**
 * The note under the masked text. It also warns while only the rules are running, once there is text
 * to check: an empty panel has nothing to warn about.
 * failed: finding went wrong, so the masked text cannot be trusted and copying is off.
 */
export function maskedNote(
  scanning: boolean,
  model: ModelState,
  failed = false,
  empty = false,
): { text: string; warn: boolean } {
  if (failed) return { text: '찾는 중에 문제가 생겼습니다. 글을 다시 고치거나 패널을 다시 열어 주세요.', warn: true };
  if (scanning) return { text: '고친 글에서 다시 찾는 중입니다. 끝나면 복사할 수 있습니다.', warn: false };
  if (!empty && model === 'loading') {
    return { text: '탐지 모델을 불러오는 중이라 이름·주소 등은 아직 대부분 놓칩니다. 보내기 전에 꼭\u00a0확인하세요.', warn: true };
  }
  if (!empty && model === 'off') {
    return { text: '탐지 모델을 꺼 두어 규칙으로만 찾았습니다. 이름·주소 등은 대부분 놓치니 보내기 전에 꼭\u00a0확인하세요.', warn: true };
  }
  if (!empty && model === 'failed') {
    return { text: '탐지 모델 없이 규칙으로만 찾아서 이름·주소 등은 대부분 놓칩니다. 보내기 전에 꼭\u00a0확인하세요.', warn: true };
  }
  return { text: '모든 개인정보를 찾지는 못합니다. 확인한 뒤 복사해 AI 채팅에 붙여넣으세요.', warn: false };
}

/** Restoring needs the original value of every placeholder in the copied text. */
export const COPY_CONFLICT = '대응표가 그사이 바뀌어 다른 자리표시자가 붙었습니다. 복사 버튼으로 다시 복사해 주세요.';

/**
 * The found value an arrow, Home or End key moves to. The values are one stop in the tab order, so a
 * long text does not take dozens of Tab presses to get past.
 */
export function stepMark(root: Element, from: EventTarget | null, key: string): HTMLElement | undefined {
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
