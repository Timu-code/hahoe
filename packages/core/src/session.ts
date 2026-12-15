import type { LanguagePack, Span } from './types';

export interface Entry {
  tag: string;
  original: string;
  type: string;
}

/**
 * Mapping between original values and placeholders. The same value always gets the same placeholder.
 * The web page keeps it in memory only. The extension keeps its entries in chrome.storage.session,
 * which also lives in memory and is cleared when the browser closes.
 */
export class MaskSession {
  private readonly byTag = new Map<string, Entry>();
  private readonly byValue = new Map<string, string>();
  private readonly counters = new Map<string, number>();

  constructor(readonly pack: LanguagePack) {}

  /** Rebuild a mapping from its entries. New placeholders continue after the highest number of each label. */
  static fromEntries(pack: LanguagePack, entries: readonly Entry[]): MaskSession {
    const session = new MaskSession(pack);
    for (const e of entries) {
      session.byTag.set(e.tag, { ...e });
      session.byValue.set(`${e.type}\u0000${e.original}`, e.tag);
      // The label ends at the last non-digit, so there is one way to split a tag: linear even on a broken one
      const m = /^\[(.*\D)(\d+)\]$/u.exec(e.tag);
      if (m) session.counters.set(m[1]!, Math.max(session.counters.get(m[1]!) ?? 0, Number(m[2])));
    }
    return session;
  }

  /**
   * Placeholder for a value. A new placeholder skips the numbers in `taken` (label + number, as
   * placeholdersIn returns them), so it never looks like one that is already in the text.
   */
  tagFor(original: string, type: string, taken: ReadonlySet<string> = new Set()): string {
    const key = `${type}\u0000${original}`;
    const found = this.byValue.get(key);
    if (found) return found;
    const label = this.pack.label(type);
    let n = this.counters.get(label) ?? 0;
    do n++;
    while (taken.has(`${label}${n}`));
    this.counters.set(label, n);
    const tag = `[${label}${n}]`;
    this.byValue.set(key, tag);
    this.byTag.set(tag, { tag, original, type });
    return tag;
  }

  lookup(label: string, n: number): Entry | undefined {
    return this.byTag.get(`[${label}${n}]`);
  }

  get entries(): Entry[] {
    return [...this.byTag.values()];
  }

  get size(): number {
    return this.byTag.size;
  }

  clone(): MaskSession {
    const copy = new MaskSession(this.pack);
    for (const [k, v] of this.byTag) copy.byTag.set(k, { ...v });
    for (const [k, v] of this.byValue) copy.byValue.set(k, v);
    for (const [k, v] of this.counters) copy.counters.set(k, v);
    return copy;
  }
}

export interface MaskedSpan extends Span {
  tag: string;
}

export interface MaskResult {
  masked: string;
  spans: MaskedSpan[];
}

/** A bracketed placeholder in a text: where it is, and its label + number ('이름1' for [이름 1]) */
export interface PlaceholderAt {
  start: number;
  end: number;
  key: string;
}

/** Bracketed text in the forms restore() reads back, wherever it is in the text */
export function findPlaceholders(text: string): PlaceholderAt[] {
  return [...text.matchAll(/[[［【]\s*([^\s\d[\]［］【】\\]+)\s*(\d+)\s*\\?[\]］】]/gu)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    key: `${m[1]}${Number(m[2])}`,
  }));
}

/** Bracketed text in the forms restore() reads back, as label + number ('이름1' for [이름 1]). */
export function placeholdersIn(text: string): Set<string> {
  return new Set(findPlaceholders(text).map((p) => p.key));
}

/**
 * Replace each span with a placeholder. Numbers follow the order of appearance in the text and skip
 * placeholders the text already holds, so restoring cannot mix the two up.
 */
export function mask(text: string, spans: readonly Span[], session: MaskSession): MaskResult {
  const taken = placeholdersIn(text);
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  const used: MaskedSpan[] = [];
  for (const s of sorted) {
    if (s.start < pos) continue; // overlaps should already be resolved by mergeSpans
    const tag = session.tagFor(text.slice(s.start, s.end), s.type, taken);
    out += text.slice(pos, s.start) + tag;
    pos = s.end;
    used.push({ ...s, tag });
  }
  return { masked: out + text.slice(pos), spans: used };
}

export interface RestoreResult {
  text: string;
  restored: number;
  /** Placeholders that are not in the mapping */
  unknown: string[];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface RestoreOptions {
  /** Applied to each value put back, e.g. to escape it for HTML */
  escape?: (value: string) => string;
}

/** A placeholder to put a value back for, with any particle after it fixed to suit the value */
export interface Restoration {
  start: number;
  /** Past the placeholder, and past the particle when that changes */
  end: number;
  /** The original value, and the fixed particle */
  text: string;
}

/**
 * Where restore() puts values back. Also matches forms the AI rewrote ([이름 1], 【이름1】, ［이름1］),
 * and Markdown that escapes the brackets (\[이름1\]), which is what ChatGPT's copy button writes.
 */
export function restorations(text: string, session: MaskSession): { found: Restoration[]; unknown: string[] } {
  const found: Restoration[] = [];
  const unknown: string[] = [];
  const labels = [...new Set(session.entries.map((e) => session.pack.label(e.type)))];
  if (labels.length === 0) return { found, unknown };
  labels.sort((a, b) => b.length - a.length);
  const re = new RegExp(`\\\\?[\\[［【]\\s*(${labels.map(escapeRe).join('|')})\\s*(\\d+)\\s*\\\\?[\\]］】]`, 'gu');
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const entry = session.lookup(m[1]!, Number(m[2]));
    if (!entry) {
      unknown.push(m[0]);
      continue;
    }
    let end = m.index + m[0].length;
    let value = entry.original;
    const fix = session.pack.adjustFollowing?.(entry.original, text.slice(end));
    if (fix) {
      value += fix.text;
      end += fix.length;
      re.lastIndex = end;
    }
    found.push({ start: m.index, end, text: value });
  }
  return { found, unknown };
}

/** Turn placeholders in an AI answer back into the original values, as restorations() finds them. */
export function restore(text: string, session: MaskSession, options: RestoreOptions = {}): RestoreResult {
  const escape = options.escape ?? ((v: string) => v);
  const { found, unknown } = restorations(text, session);
  let out = '';
  let pos = 0;
  for (const r of found) {
    out += text.slice(pos, r.start) + escape(r.text);
    pos = r.end;
  }
  return { text: out + text.slice(pos), restored: found.length, unknown };
}
