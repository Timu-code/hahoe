/**
 * Side panel logic without the UI, so it can be tested on its own.
 * TypeScript 7 cannot type-check .svelte files (svelte-check needs the TypeScript 5 API), so the
 * component only wires these functions to the screen.
 */
import { mask, MaskSession, restore, type Span } from '@hahoe/core';
import { label } from '@hahoe/ko';

export type ModelState = 'loading' | 'ready' | 'failed';

/** Choices are keyed by type and value, so the same value flips everywhere at once. */
export const keyOf = (text: string, s: Span) => `${s.type}\u0000${text.slice(s.start, s.end)}`;

export interface Choices {
  /** Types masked by default */
  enabled: ReadonlySet<string>;
  /** Per-value on/off choices the user clicked, by keyOf */
  overrides: ReadonlyMap<string, boolean>;
}

export const isOn = (text: string, s: Span, c: Choices) => c.overrides.get(keyOf(text, s)) ?? c.enabled.has(s.type);

export interface Segment {
  text: string;
  /** Index into spans, for a found value */
  span?: number;
  on?: boolean;
  label?: string;
}

/** The text cut into plain runs and found values, for drawing the preview. */
export function segments(text: string, spans: readonly Span[], c: Choices): Segment[] {
  const out: Segment[] = [];
  let pos = 0;
  spans.forEach((s, i) => {
    if (s.start < pos) return; // overlaps are resolved by detectAll already
    if (s.start > pos) out.push({ text: text.slice(pos, s.start) });
    out.push({ text: text.slice(s.start, s.end), span: i, on: isOn(text, s, c), label: label(s.type) });
    pos = s.end;
  });
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

export interface Draft {
  masked: string;
  /** Copy of the committed mapping with this text's placeholders added */
  session: MaskSession;
  /** Values masked */
  on: number;
}

/**
 * Mask with a copy of the committed mapping. Nothing is fixed until the masked text is copied,
 * so a value the user turns off again never keeps a placeholder.
 */
export function maskDraft(text: string, spans: readonly Span[], c: Choices, committed: MaskSession): Draft {
  const session = committed.clone();
  const chosen = spans.filter((s) => isOn(text, s, c));
  return { masked: mask(text, chosen, session).masked, session, on: chosen.length };
}

export interface Restored {
  text: string;
  note: string;
}

/** Before the first copy, restore with the draft mapping shown on screen. */
export function restoreAnswer(answer: string, committed: MaskSession, draft: MaskSession): Restored {
  const r = restore(answer, committed.size > 0 ? committed : draft);
  let note = '';
  if (r.unknown.length) note = `대응표에 없는 자리표시자는 그대로 두었습니다: ${[...new Set(r.unknown)].join(' ')}`;
  else if (answer) note = `${r.restored}곳을 되돌렸습니다.`;
  return { text: r.text, note };
}

/** The status at the top of the panel: what is going on, then what it means for finding */
export function modelStatus(model: ModelState): { title: string; detail: string; state: 'busy' | 'ready' | 'error' } {
  if (model === 'ready') return { title: '준비됨', detail: '규칙과 탐지 모델이 이\u00a0기기에서 돌아갑니다.', state: 'ready' };
  if (model === 'failed') {
    return { title: '규칙으로만 찾는 중', detail: '탐지 모델을 불러오지 못했습니다. 이름과 주소는 찾지 못합니다.', state: 'error' };
  }
  return { title: '탐지 모델 준비 중', detail: '지금 붙여넣어도 규칙으로 가립니다.', state: 'busy' };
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
    return { text: '탐지 모델을 불러오는 중이라 이름·주소 등은 아직 찾지 못합니다. 보내기 전에 꼭\u00a0확인하세요.', warn: true };
  }
  if (!empty && model === 'failed') {
    return { text: '탐지 모델 없이 규칙으로만 찾아서 이름·주소 등은 찾지 못합니다. 보내기 전에 꼭\u00a0확인하세요.', warn: true };
  }
  return { text: '이\u00a0글을 AI 채팅에 붙여넣으세요. 복사하면 대응표에 들어갑니다.', warn: false };
}

/** Restoring needs the original value of every placeholder in the copied text. */
export const COPY_CONFLICT = '대응표가 그사이 바뀌어 다른 자리표시자가 붙었습니다. 복사 버튼으로 다시 복사해 주세요.';
