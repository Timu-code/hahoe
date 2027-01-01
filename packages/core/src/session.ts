import { placeholderInAddress } from './links';
import type { LanguagePack, Span, StandIn, StandInFound, StandInGiver } from './types';

/** One value in the mapping: the n-th placeholder of its type */
export interface Entry {
  type: string;
  /** Number in the placeholder, counted per type from 1 */
  n: number;
  original: string;
  /** The made-up value written for it, if it ever got one (탁도헌). Its placeholder still restores. */
  shown?: string;
}

/** An entry with what is written for it in the text now: [이름1], or its made-up value */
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
    return data.entries
      .filter(
        (e): e is Entry =>
          isRecord(e) && typeof e.type === 'string' && typeof e.original === 'string' && Number.isSafeInteger(e.n) && (e.n as number) > 0,
      )
      .map(({ type, n, original, shown }) => ({ type, n, original, ...(typeof shown === 'string' && shown && { shown }) }));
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
  /** Write made-up values instead of placeholders where the language pack has them. Restoring reads both either way. */
  standIns = false;
  private readonly list: Entry[] = [];
  /** By every label + number restore() reads for an entry (keyOf) */
  private readonly byKey = new Map<string, Entry>();
  private readonly byValue = new Map<string, Entry>();
  /** Highest number given to each type */
  private readonly counters: Map<string, number>;
  /**
   * What restoring looks for. Made when first needed and again once the mapping has changed, as making them goes
   * through every value: a table is restored cell by cell.
   */
  private finder: ((text: string) => StandInFound[]) | null = null;
  private pattern: RegExp | null = null;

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
   * highest number of each type, and after the numbers of an earlier mapping in `after`.
   */
  static fromMapping(pack: LanguagePack, data: unknown, after: Readonly<Record<string, number>> = {}): MaskSession {
    const session = new MaskSession(pack, after);
    for (const e of storedEntries(data)) {
      const taken = session.labelsOf(e.type).some((l) => session.byKey.has(keyOf(l, e.n)));
      if (!taken && !session.byValue.has(`${e.type}\u0000${e.original}`)) {
        // Written for two values, it could not be told whose it is
        session.add(session.standsForOther(e) ? { ...e, shown: undefined } : e);
      }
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
    const freshShown = new Set<string>();
    /** Entries here that get the made-up value they have there */
    const named: [Entry, string][] = [];
    let clashes = 0;
    for (const e of storedEntries(data)) {
      const keys = this.labelsOf(e.type).map((l) => keyOf(l, e.n));
      const value = `${e.type}\u0000${e.original}`;
      const here = keys.map((k) => this.byKey.get(k)).find(Boolean);
      const same = this.byValue.get(value);
      if (here && here === same && (!e.shown || !here.shown || e.shown === here.shown) && !this.standsForOther(e)) {
        if (!e.shown || here.shown) continue;
        if (freshShown.has(e.shown)) clashes++;
        named.push([here, e.shown]);
        freshShown.add(e.shown);
        continue;
      }
      const twin = keys.map((k) => freshKeys.get(k)).find(Boolean);
      if (twin && twin.type === e.type && twin.original === e.original) continue;
      if (here || same || twin || freshValues.has(value) || this.standsForOther(e) || (e.shown && freshShown.has(e.shown))) clashes++;
      else {
        fresh.push(e);
        for (const k of keys) freshKeys.set(k, e);
        freshValues.add(value);
        if (e.shown) freshShown.add(e.shown);
      }
    }
    if (clashes === 0) {
      for (const e of fresh) this.add(e);
      for (const [e, shown] of named) this.show(e, shown);
    }
    return { added: clashes ? 0 : fresh.length, clashes };
  }

  /** Whether its made-up value is written for another value here */
  private standsForOther(e: Entry): boolean {
    return !!e.shown && this.list.some((o) => o.shown === e.shown && (o.type !== e.type || o.original !== e.original));
  }

  toMapping(): Mapping {
    return { format: 'hahoe-mapping', version: 1, entries: this.list.map((e) => ({ ...e })) };
  }

  /** Every name restore() reads for a type, in each language */
  labelsOf(type: string): readonly string[] {
    return this.pack.labels?.(type) ?? [this.pack.label(type)];
  }

  private add({ type, n, original, shown }: Entry): Entry {
    const entry: Entry = { type, n, original, ...(shown && { shown }) };
    this.list.push(entry);
    this.byValue.set(`${type}\u0000${original}`, entry);
    for (const l of this.labelsOf(type)) if (!this.byKey.has(keyOf(l, n))) this.byKey.set(keyOf(l, n), entry);
    this.counters.set(type, Math.max(this.counters.get(type) ?? 0, n));
    this.finder = this.pattern = null;
    return entry;
  }

  /** Gives a value its made-up one, or takes it away again */
  show(e: Entry, shown: string | undefined): void {
    if (shown) e.shown = shown;
    else delete e.shown;
    this.finder = null;
  }

  placeholderOf(e: Entry): string {
    return `[${this.pack.label(e.type)}${e.n}]`;
  }

  /** What is written for a value: its placeholder, or its made-up value while standIns is on */
  tagOf(e: Entry): string {
    return (this.standIns && e.shown) || this.placeholderOf(e);
  }

  /** Every type the pack or the mapping knows */
  private get types(): Set<string> {
    return new Set([...(this.pack.types ?? []), ...this.list.map((e) => e.type)]);
  }

  /** The values that ever got a made-up one */
  get named(): (Entry & StandIn)[] {
    return this.list.filter((e): e is Entry & StandIn => !!e.shown);
  }

  /** Where a text holds made-up values of this mapping */
  standInsIn(text: string): StandInFound[] {
    if (!this.finder) {
      const named = this.named;
      this.finder = (named.length > 0 && this.pack.standInFinder?.(named)) || (() => []);
    }
    return this.finder(text);
  }

  /**
   * Finds placeholders by every name of every type, also in the forms an AI rewrites them to (restorations).
   * In any case: an AI may write [Name1] for [NAME1]. A backslash in front belongs to it only if the closing
   * bracket has one too, as Markdown writes them. Otherwise it is of the text: C:\Users\[이름1]
   */
  get placeholders(): RegExp {
    if (!this.pattern) {
      const labels = [...new Set([...this.types].flatMap((t) => this.labelsOf(t)))].sort((a, b) => b.length - a.length);
      const names = labels.length ? labels.map(escapeRe).join('|') : '(?!)';
      this.pattern = new RegExp(`(?:\\\\(?=[^\\\\\\]］】]*\\\\[\\]］】]))?[\\[［【]\\s*(${names})\\s*(\\d+)\\s*\\\\?[\\]］】]`, 'giu');
    }
    return this.pattern;
  }

  /** Whether a placeholder stands for a value here */
  knows(placeholder: string): boolean {
    return [...placeholder.matchAll(this.placeholders)].some((m) => !!this.lookup(m[1]!, Number(m[2])));
  }

  /** What gives made-up values for a text, unlike anything in it or in this mapping. null while they are off. */
  standInsFor(text: string): StandInGiver | null {
    if (!this.standIns) return null;
    return this.pack.standInsFor?.([text, ...this.list.map((e) => e.original)].join('\n'), this.named, text) ?? null;
  }

  /**
   * The spans without this mapping's own made-up values, which are in a text masked before, such as a
   * draft of the AI or the chat box. They are not anyone's data, unless the user says so. A real person
   * who has the very same name cannot be told apart, and is left as well. But a 도헌 is masked once the text or
   * the mapping has a real 박도헌.
   */
  notOwn<S extends Span>(text: string, spans: readonly S[]): S[] {
    const own = this.standInsIn(text);
    const made = new Set(spans.filter((s) => s.source !== 'user' && own.some((o) => o.start <= s.start && s.end <= o.end)));
    if (!made.size) return [...spans];
    const valueOf = (s: S) => text.slice(s.start, s.end);
    /** The real values of each type, one on a line */
    const real = new Map<string, string>();
    const others = spans.filter((s) => !made.has(s)).map((s) => ({ type: s.type, original: valueOf(s) }));
    for (const { type, original } of [...this.list, ...others]) real.set(type, `${real.get(type) ?? ''}\n${original}`);
    return spans.filter((s) => !made.has(s) || real.get(s.type)?.includes(valueOf(s)));
  }

  /**
   * The entry of a value, made if it has none, with a made-up value while standIns is on, which `give`
   * (standInsFor) makes for the text it goes into. A new placeholder skips the numbers in `taken` (label +
   * number, as placeholdersIn returns them) under any name of its type, so it never looks like one that is
   * already in the text, in whatever language that one was written.
   */
  entryFor(original: string, type: string, taken: ReadonlySet<string> = new Set(), give = this.standInsFor(original)): Entry {
    const entry = this.byValue.get(`${type}\u0000${original}`) ?? this.number(original, type, taken);
    if (this.standIns && !entry.shown) {
      const shown = give?.(type, original, entry.n);
      if (shown) this.show(entry, shown);
    }
    return entry;
  }

  /** What to write for a value (entryFor, tagOf) */
  tagFor(original: string, type: string): string {
    return this.tagOf(this.entryFor(original, type));
  }

  /**
   * New placeholders also go on after those in a text that this mapping does not have, up to 1000 further: typed by the
   * user, or of an earlier mapping. A later value with the same number would come back in their place.
   */
  goPast(text: string): void {
    const others = [...text.matchAll(this.placeholders)].filter((m) => !this.lookup(m[1]!, Number(m[2])));
    if (!others.length) return;
    for (const type of this.types) {
      const names = new Set(this.labelsOf(type).map((l) => l.toLowerCase()));
      const now = this.counters.get(type) ?? 0;
      const numbers = others.filter((m) => names.has(m[1]!.toLowerCase())).map((m) => Number(m[2]));
      const last = numbers.reduce((a, n) => (n > a && n <= now + 1000 ? n : a), now);
      if (last > now) this.counters.set(type, last);
    }
  }

  private number(original: string, type: string, taken: ReadonlySet<string>): Entry {
    const labels = this.labelsOf(type);
    // Two types can share a name (an unknown type falls back to that of the words always masked)
    const current = this.pack.label(type);
    let n = this.counters.get(type) ?? 0;
    do n++;
    while (labels.some((l) => taken.has(keyOf(l, n))) || this.byKey.has(keyOf(current, n)));
    return this.add({ type, n, original });
  }

  /** The entry a placeholder stands for, by any name of its type and in any case */
  lookup(label: string, n: number): Entry | undefined {
    return this.byKey.get(keyOf(label, n));
  }

  get entries(): TaggedEntry[] {
    return this.list.map((e) => ({ ...e, tag: this.tagOf(e) }));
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
    copy.standIns = this.standIns;
    for (const e of this.list) copy.add(e);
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
 *
 * A made-up value is only written if restoring finds it again in each of its places. 수빈 in 수빈아빠 gets its
 * placeholder, as 도헌아빠 is not taken for 도헌.
 */
export function mask(text: string, spans: readonly Span[], session: MaskSession, options: MaskOptions = {}): MaskResult {
  const taken = placeholdersIn(text);
  session.goPast(text);
  const give = session.standInsFor(text);
  /** Those that had a made-up value before, which an answer may still have */
  const before = new Set<Entry>(session.named);
  const sorted = session.notOwn(text, spans).sort((a, b) => a.start - b.start);
  let pos = 0;
  const used: MaskedSpan[] = [];
  const entries: Entry[] = [];
  for (const s of sorted) {
    if (s.start < pos) continue; // overlaps should already be resolved by mergeSpans
    let start = s.start;
    if (options.partial?.has(s.type)) {
      const keep = session.pack.visiblePart?.(s.type, text.slice(s.start, s.end)) ?? 0;
      // All of the value staying visible would mask nothing: then it is masked whole
      if (keep > 0 && keep < s.end - s.start) start += keep;
    }
    const entry = session.entryFor(text.slice(start, s.end), s.type, taken, give);
    entries.push(entry);
    used.push({ ...s, start, tag: session.tagOf(entry) });
    pos = s.end;
  }
  for (;;) {
    let masked = '';
    pos = 0;
    const at = used.map((s) => {
      masked += text.slice(pos, s.start) + s.tag;
      pos = s.end;
      return masked.length;
    });
    masked += text.slice(pos);
    if (!session.standIns) return { masked, spans: used };
    const found = new Map(session.standInsIn(masked).map((f) => [f.end, f]));
    const lost = new Set(
      entries.filter((e, i) => {
        const { tag } = used[i]!;
        const f = found.get(at[i]!);
        return tag !== session.placeholderOf(e) && !(f?.value === e.original && f.end - f.start === tag.length);
      }),
    );
    if (!lost.size) return { masked, spans: used };
    for (const e of lost) if (!before.has(e)) session.show(e, undefined);
    entries.forEach((e, i) => {
      if (lost.has(e)) used[i]!.tag = session.placeholderOf(e);
    });
  }
}

export interface RestoreResult {
  text: string;
  restored: number;
  /** Placeholders that are not in the mapping, and shortened made-up names that two people share */
  unknown: string[];
}

/** Text as it is matched in a regular expression */
export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface RestoreOptions {
  /** Applied to each value put back, e.g. to escape it for HTML */
  escape?: (value: string) => string;
}

/** A placeholder to put a value back for, with any particle after it fixed to suit the value */
export interface Restoration {
  start: number;
  /** Past the placeholder, and past the particle when that changes */
  end: number;
  /** What stood there for the value: [이름1] as the text has it, or a made-up value */
  written: string;
  /** The original value, and the fixed particle */
  text: string;
  /** The original value alone, or the part of it that a shortened made-up name stands for */
  value: string;
}

/**
 * Where restore() puts values back. Also matches forms the AI rewrote ([이름 1], 【이름1】, ［이름1］),
 * Markdown that escapes the brackets (\[이름1\]), which is what ChatGPT's copy button writes, and the
 * names of other languages in any case ([NAME1], [Name 1]). Made-up values come back too, whole or shortened.
 */
export function restorations(text: string, session: MaskSession): { found: Restoration[]; unknown: string[] } {
  const found: Restoration[] = [];
  const unknown: string[] = [];
  const places: StandInFound[] = session.standInsIn(text);
  for (const m of text.matchAll(session.placeholders)) {
    places.push({ start: m.index, end: m.index + m[0].length, value: session.lookup(m[1]!, Number(m[2]))?.original ?? null });
  }
  // [이름1]([전화1]) as Gemini's copy button writes it: the address became a search for it
  for (const m of text.matchAll(/(?<=\]\()https:\/\/www\.google\.com\/search\?q=[^)\s]+(?=\))/g)) {
    const tag = placeholderInAddress(m[0], session);
    const [known] = tag ? tag.matchAll(session.placeholders) : [];
    const value = known && session.lookup(known[1]!, Number(known[2]))?.original;
    if (value) places.push({ start: m.index, end: m.index + m[0].length, value });
  }
  places.sort((a, b) => a.start - b.start);
  let pos = 0;
  for (const { start, end: after, value } of places) {
    if (start < pos) continue;
    if (value === null) {
      unknown.push(text.slice(start, after));
      continue;
    }
    let end = after;
    let put = value;
    const fix = session.pack.adjustFollowing?.(value, text.slice(end));
    if (fix) {
      put += fix.text;
      end += fix.length;
    }
    found.push({ start, end, written: text.slice(start, after), text: put, value });
    pos = end;
  }
  return { found, unknown };
}

/**
 * The values put back that are none of `own`, the values of the text the answer should be about. An earlier text had
 * them: in a chat that went on with the next customer, the AI may name the one before. Each is looked up as it was
 * masked, since what comes back may be written in another way (E. Carter), or be a part of another value.
 */
export function fromEarlier(answer: string, session: MaskSession, own: ReadonlySet<string>): string[] {
  const others = restorations(answer, session).found.filter((r) => !own.has(r.value));
  // Mostly there are none, and a session of a large mapping takes seconds to make
  if (!others.length) return [];
  const all = session.toMapping();
  const only = MaskSession.fromMapping(session.pack, { ...all, entries: all.entries.filter((e) => own.has(e.original)) });
  // The same words for the same value: of Arden Whitlock (Jane Doe), Arden may also be the Arden Penhallow of this text
  const placeOf = (r: Restoration) => `${r.start} ${r.written} ${r.value}`;
  const known = new Set(restorations(answer, only).found.map(placeOf));
  return [...new Set(others.filter((r) => !known.has(placeOf(r))).map((r) => r.value))];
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
