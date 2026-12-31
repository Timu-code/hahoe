/**
 * Side panel logic without the UI, so it can be tested on its own.
 * TypeScript 7 cannot type-check .svelte files (svelte-check needs the TypeScript 5 API), so the
 * component only wires these functions to the screen.
 */
import { fromEarlier, mask, MaskSession, restorations, type MaskedSpan, type Span, type TaggedEntry } from '@hahoe/core';
import { PANEL, SHARED } from '@hahoe/texts';
import { KINDS } from '@hahoe/ui/language';
import { keyOf } from '@hahoe/ui/marks';
import type { ModelState } from '@hahoe/ui/models';

export interface Choices {
  /** Types masked by default */
  enabled: ReadonlySet<string>;
  /** Per-value on/off choices the user clicked, by keyOf */
  overrides: ReadonlyMap<string, boolean>;
  /** Types masked in part only */
  partial?: ReadonlySet<string>;
  /** Made-up values instead of placeholders */
  standIns?: boolean;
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
    out.push({ text: on?.tag ?? value, span: i, on: !!on, label: KINDS.name(s.type), value });
    pos = s.end;
  });
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

/** A run of a text that is typed: twin is the original value it stands for, where it is marked */
export interface Run {
  text: string;
  twin?: string;
}

/** A text cut at the places given, which do not overlap */
function runsOf(text: string, places: readonly { start: number; end: number; twin: string }[]): Run[] {
  const out: Run[] = [];
  let pos = 0;
  for (const { start, end, twin } of places) {
    if (start > pos) out.push({ text: text.slice(pos, start) });
    out.push({ text: text.slice(start, end), twin });
    pos = end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

/**
 * The user's text with the masked values marked. While it is typed the last scan is of an older text, so the values
 * known from that one are marked wherever they stand now.
 */
export function typedRuns(text: string, scanned: string, spans: readonly Span[], masked: readonly MaskedSpan[]): Run[] {
  const whole = new Map(spans.map((s) => [s.end, scanned.slice(s.start, s.end)]));
  const places = masked.map((m) => ({ start: m.start, end: m.end, twin: whole.get(m.end) ?? scanned.slice(m.start, m.end) }));
  if (text === scanned) return runsOf(text, places);
  const twins = new Map(places.map((p) => [scanned.slice(p.start, p.end), p.twin]));
  if (!twins.size) return runsOf(text, []);
  const known = [...twins.keys()].sort((a, b) => b.length - a.length).map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return runsOf(text, [...text.matchAll(new RegExp(known.join('|'), 'g'))].map((m) => ({ start: m.index, end: m.index + m[0].length, twin: twins.get(m[0])! })));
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
  session.standIns = c.standIns === true;
  const chosen = spans.filter((s) => isOn(text, s, c));
  return { ...mask(text, chosen, session, { partial: c.partial }), session };
}

/** The stored mapping as the panel lists it, with what is written for each value now */
export function mappingRows(committed: MaskSession, standIns: boolean): TaggedEntry[] {
  const copy = committed.clone();
  copy.standIns = standIns;
  return copy.entries;
}

/** A run of the restored answer: plain text, or a value put back with the particle that had to change after it */
export interface RestoredPart {
  text: string;
  value?: string;
}

export interface Restored {
  text: string;
  parts: RestoredPart[];
  /** The answer as it came, with the placeholders that are restored marked */
  typed: Run[];
  /** Placeholders restored */
  count: number;
  note: string;
  /** Some placeholders were not in the mapping, so the answer is not fully restored */
  warn: boolean;
  /** It has values of an earlier text, which may belong to someone else */
  mixed: boolean;
}

/**
 * Before the first copy, restore with the draft mapping shown on screen. The note names the placeholders
 * left as they were, and the values of an earlier text. `own` has those of the text on
 * screen, if any of them are masked.
 */
export function restoreAnswer(answer: string, committed: MaskSession, draft: MaskSession, own?: ReadonlySet<string>): Restored {
  const session = committed.size > 0 ? committed : draft;
  const { found, unknown } = restorations(answer, session);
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
  if (left.length) note = SHARED.leftAsIs(left.join(' '));
  else if (answer && !found.length) note = SHARED.nothingToRestore;
  const earlier = own ? fromEarlier(answer, session, own) : [];
  if (earlier.length) note = `${SHARED.fromEarlier(earlier)}\n${note}`.trim();
  const typed = runsOf(answer, found.map((r) => ({ start: r.start, end: r.start + r.written.length, twin: r.value })));
  return { text: parts.map((p) => p.text).join(''), parts, typed, count: found.length, note, warn: left.length > 0, mixed: earlier.length > 0 };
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

/**
 * The status at the top of the panel: what is going on in a few words, and in its tip what that means for finding.
 * download: what it waits for, or what failed, is the model for English, which does not ship with the extension.
 */
export function modelStatus(model: ModelState, download = false): { title: string; detail: string; state: 'busy' | 'ready' | 'off' | 'error' } {
  if (model === 'off') return { title: PANEL.rulesOnly, detail: PANEL.rulesOnlyDetail, state: 'off' };
  if (model === 'ready') return { title: PANEL.ready, detail: SHARED.readyDetail(SHARED.thisBrowser), state: 'ready' };
  const [title, detail, why, state] =
    model === 'failed'
      ? ([SHARED.modelFailed, SHARED.rulesOnlyDetail, SHARED.modelNotDownloaded, 'error'] as const)
      : ([SHARED.modelLoading, PANEL.loadingDetail, PANEL.modelDownload, 'busy'] as const);
  return { title, detail: download ? `${why} ${detail}` : detail, state };
}

/**
 * The note under the masked text. It also warns while only the rules are running, once there is text
 * to check: an empty panel has nothing to warn about.
 * failed: finding went wrong, so the masked text cannot be trusted and copying is off.
 * foundLate: how many more values were masked after the text was copied, which the copy still has.
 */
export function maskedNote(
  scanning: boolean,
  model: ModelState,
  failed = false,
  empty = false,
  foundLate: number | null = null,
): { text: string; warn: boolean } {
  if (failed) return { text: PANEL.failed, warn: true };
  if (scanning) return { text: PANEL.findingAgain, warn: false };
  if (!empty && foundLate !== null) return { text: SHARED.foundLate(foundLate), warn: true };
  if (!empty && model === 'loading') {
    return { text: SHARED.loadingNote, warn: true };
  }
  if (!empty && model === 'off') {
    return { text: PANEL.modelOffNote, warn: true };
  }
  if (!empty && model === 'failed') {
    return { text: SHARED.failedNote, warn: true };
  }
  return { text: PANEL.checkNote, warn: false };
}

/** Restoring needs the original value of every placeholder in the copied text. */
export const copyConflict = () => PANEL.copyConflict;
