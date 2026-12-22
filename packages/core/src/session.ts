import type { LanguagePack, Span } from './types';

/** One value in the mapping: the n-th placeholder of its type */
export interface Entry {
  type: string;
  /** Number in the placeholder, counted per type from 1 */
  n: number;
  original: string;
}

/** An entry with its placeholder as written in the text now, e.g. [이름1] */
export interface TaggedEntry extends Entry {
  tag: string;
}

/**
 * The mapping as it is stored. It holds types and numbers, not placeholders, so a mapping made in one
 * language still restores placeholders written in another.
 */
export interface Mapping {
  format: 'hahoe-mapping';
  version: 1;
  entries: Entry[];
}

/** Label + number as placeholdersIn() returns them, lowercased so [NAME1] and [Name1] are the same */
const keyOf = (label: string, n: number) => `${label.toLowerCase()}${n}`;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** The entries of a stored mapping, or of the array of { tag, original, type } that versions up to 0.6 stored */
function storedEntries(data: unknown): Entry[] {
  if (isRecord(data) && data.format === 'hahoe-mapping' && data.version === 1 && Array.isArray(data.entries)) {
    return data.entries.filter(
      (e): e is Entry =>
        isRecord(e) && typeof e.type === 'string' && typeof e.original === 'string' && Number.isSafeInteger(e.n) && (e.n as number) > 0,
    );
  }
  if (!Array.isArray(data)) return [];
  return data.flatMap((e) => {
    if (!isRecord(e) || typeof e.tag !== 'string' || typeof e.type !== 'string' || typeof e.original !== 'string') return [];
    // The label ends at the last non-digit, so there is one way to split a tag: linear even on a broken one
    const n = Number(/^\[.*\D(\d+)\]$/u.exec(e.tag)?.[1]);
    return Number.isSafeInteger(n) && n > 0 ? [{ type: e.type, n, original: e.original }] : [];
  });
}

/**
 * Mapping between original values and placeholders. The same value always gets the same placeholder.
 * The web page keeps it in memory only. The extension keeps its entries in chrome.storage.session,
 * which also lives in memory and is cleared when the browser closes.
 */
export class MaskSession {
  private readonly list: TaggedEntry[] = [];
  /** By every label + number restore() reads for an entry (keyOf) */
  private readonly byKey = new Map<string, TaggedEntry>();
  private readonly byValue = new Map<string, TaggedEntry>();
  /** Highest number given to each type */
  private readonly counters: Map<string, number>;

  /** `after` holds the numbers of an earlier mapping (`numbers`): new placeholders continue after them, so an old answer never gets a new value */
  constructor(
    readonly pack: LanguagePack,
    after: Readonly<Record<string, number>> = {},
  ) {
    this.counters = new Map(Object.entries(after));
  }

  /**
   * Rebuild a mapping as toMapping() stored it, or as older versions did. Entries that are not well
   * formed are left out, and anything else gives an empty mapping. New placeholders continue after the
   * highest number of each type.
   */
  static fromMapping(pack: LanguagePack, data: unknown): MaskSession {
    const session = new MaskSession(pack);
    for (const e of storedEntries(data)) {
      const taken = session.labelsOf(e.type).some((l) => session.byKey.has(keyOf(l, e.n)));
      if (!taken && !session.byValue.has(`${e.type}\u0000${e.original}`)) session.add(e.type, e.n, e.original);
    }
    return session;
  }

  /**
   * Take in a mapping from elsewhere, such as a locked file (locked.ts), keeping what is here. Nothing is
   * taken if any entry disagrees with this one: a placeholder here that stands for another value, or a
   * value here under another placeholder, as every value has one placeholder only. Then `clashes` counts
   * those entries, and the caller may start over with fromMapping instead.
   */
  adopt(data: unknown): { added: number; clashes: number } {
    const fresh: Entry[] = [];
    // The new entries by every label + number and by value, as add() files them: two types may share a label
    const freshKeys = new Map<string, Entry>();
    const freshValues = new Set<string>();
    let clashes = 0;
    for (const e of storedEntries(data)) {
      const keys = this.labelsOf(e.type).map((l) => keyOf(l, e.n));
      const value = `${e.type}\u0000${e.original}`;
      const here = keys.map((k) => this.byKey.get(k)).find(Boolean);
      const same = this.byValue.get(value);
      if (here && here === same) continue;
      const twin = keys.map((k) => freshKeys.get(k)).find(Boolean);
      if (twin && twin.type === e.type && twin.original === e.original) continue;
      if (here || same || twin || freshValues.has(value)) clashes++;
      else {
        fresh.push(e);
        for (const k of keys) freshKeys.set(k, e);
        freshValues.add(value);
      }
    }
    if (clashes === 0) for (const e of fresh) this.add(e.type, e.n, e.original);
    return { added: clashes ? 0 : fresh.length, clashes };
  }

  toMapping(): Mapping {
    return { format: 'hahoe-mapping', version: 1, entries: this.list.map(({ type, n, original }) => ({ type, n, original })) };
  }

  /** Every name restore() reads for a type, in each language */
  labelsOf(type: string): readonly string[] {
    return this.pack.labels?.(type) ?? [this.pack.label(type)];
  }

  private add(type: string, n: number, original: string): TaggedEntry {
    const entry = { type, n, original, tag: `[${this.pack.label(type)}${n}]` };
    this.list.push(entry);
    this.byValue.set(`${type}\u0000${original}`, entry);
    for (const l of this.labelsOf(type)) if (!this.byKey.has(keyOf(l, n))) this.byKey.set(keyOf(l, n), entry);
    this.counters.set(type, Math.max(this.counters.get(type) ?? 0, n));
    return entry;
  }

  /**
   * Placeholder for a value. A new placeholder skips the numbers in `taken` (label + number, as
   * placeholdersIn returns them) under any name of its type, so it never looks like one that is already
   * in the text, in whatever language that one was written.
   */
  tagFor(original: string, type: string, taken: ReadonlySet<string> = new Set()): string {
    const found = this.byValue.get(`${type}\u0000${original}`);
    if (found) return found.tag;
    const labels = this.labelsOf(type);
    // Two types can share a name (an unknown type falls back to that of the words always masked)
    const current = this.pack.label(type);
    let n = this.counters.get(type) ?? 0;
    do n++;
    while (labels.some((l) => taken.has(keyOf(l, n))) || this.byKey.has(keyOf(current, n)));
    return this.add(type, n, original).tag;
  }

  /** The entry a placeholder stands for, by any name of its type and in any case */
  lookup(label: string, n: number): TaggedEntry | undefined {
    return this.byKey.get(keyOf(label, n));
  }

  get entries(): TaggedEntry[] {
    return [...this.list];
  }

  /** Highest number given to each type. Holds no value. */
  get numbers(): Record<string, number> {
    return Object.fromEntries(this.counters);
  }

  get size(): number {
    return this.list.length;
  }

  clone(): MaskSession {
    const copy = new MaskSession(this.pack, this.numbers);
    for (const e of this.list) copy.add(e.type, e.n, e.original);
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

/** A bracketed placeholder in a text: where it is, and its label + number, lowercased ('이름1' for [이름 1], 'name1' for [NAME1]) */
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
    key: keyOf(m[1]!, Number(m[2])),
  }));
}

/** Bracketed text in the forms restore() reads back, as label + number, lowercased ('이름1' for [이름 1]). */
export function placeholdersIn(text: string): Set<string> {
  return new Set(findPlaceholders(text).map((p) => p.key));
}

export interface MaskOptions {
  /**
   * Types masked in part only: the start of each value that the language pack's visiblePart() names
   * stays as it is, e.g. 서울 마포구 [주소1]. The returned spans start after it.
   */
  partial?: ReadonlySet<string>;
}

/**
 * Replace each span with a placeholder. Numbers follow the order of appearance in the text and skip
 * placeholders the text already holds, so restoring cannot mix the two up.
 */
export function mask(text: string, spans: readonly Span[], session: MaskSession, options: MaskOptions = {}): MaskResult {
  const taken = placeholdersIn(text);
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  const used: MaskedSpan[] = [];
  for (const s of sorted) {
    if (s.start < pos) continue; // overlaps should already be resolved by mergeSpans
    let start = s.start;
    if (options.partial?.has(s.type)) {
      const keep = session.pack.visiblePart?.(s.type, text.slice(s.start, s.end)) ?? 0;
      // All of the value staying visible would mask nothing: then it is masked whole
      if (keep > 0 && keep < s.end - s.start) start += keep;
    }
    const tag = session.tagFor(text.slice(start, s.end), s.type, taken);
    out += text.slice(pos, start) + tag;
    pos = s.end;
    used.push({ ...s, start, tag });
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
  /** The original value alone */
  value: string;
}

/**
 * Where restore() puts values back. Also matches forms the AI rewrote ([이름 1], 【이름1】, ［이름1］),
 * Markdown that escapes the brackets (\[이름1\]), which is what ChatGPT's copy button writes, and the
 * names of other languages in any case ([NAME1], [Name 1]).
 */
export function restorations(text: string, session: MaskSession): { found: Restoration[]; unknown: string[] } {
  const found: Restoration[] = [];
  const unknown: string[] = [];
  const types = new Set([...(session.pack.types ?? []), ...session.entries.map((e) => e.type)]);
  const labels = [...new Set([...types].flatMap((t) => session.labelsOf(t)))];
  if (labels.length === 0) return { found, unknown };
  labels.sort((a, b) => b.length - a.length);
  // Any case: an AI may write [Name1] for [NAME1]
  const re = new RegExp(`\\\\?[\\[［【]\\s*(${labels.map(escapeRe).join('|')})\\s*(\\d+)\\s*\\\\?[\\]］】]`, 'giu');
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const entry = session.lookup(m[1]!, Number(m[2]));
    if (!entry) {
      unknown.push(m[0]);
      continue;
    }
    let end = m.index + m[0].length;
    let put = entry.original;
    const fix = session.pack.adjustFollowing?.(entry.original, text.slice(end));
    if (fix) {
      put += fix.text;
      end += fix.length;
      re.lastIndex = end;
    }
    found.push({ start: m.index, end, text: put, value: entry.original });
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
