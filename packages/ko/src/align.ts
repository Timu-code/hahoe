/**
 * Align tokens to offsets in the original text (BERT WordPiece) and group BIO labels into entities.
 * The transformers.js tokenizer returns no offsets, so we align them ourselves.
 * The Korean model's tokenizer neither lowercases nor strips accents, so token characters match the original
 * text exactly. For a tokenizer that does both, the text is first treated the same way.
 */

const SPECIAL = new Set(['[CLS]', '[SEP]', '[PAD]', '[MASK]']);

/** BERT's punctuation test: every ASCII symbol plus Unicode category P */
function isPunct(ch: string): boolean {
  const cp = ch.codePointAt(0)!;
  if ((cp >= 33 && cp <= 47) || (cp >= 58 && cp <= 64) || (cp >= 91 && cp <= 96) || (cp >= 123 && cp <= 126)) {
    return true;
  }
  return /\p{P}/u.test(ch);
}

/** CJK ideographs, which BERT splits off one character at a time */
function isCjkIdeograph(ch: string): boolean {
  const cp = ch.codePointAt(0)!;
  return (
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x20000 && cp <= 0x2a6df) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x2f800 && cp <= 0x2fa1f)
  );
}

/** Characters that normalization removes or turns into spaces: whitespace, control and format characters */
const isSkippable = (ch: string) => /[\s\p{Cc}\p{Cf}�]/u.test(ch);

/** [UNK] stands for one whole word. Find where that word ends. */
function endOfWord(text: string, p: number): number {
  const ch = text[p];
  if (ch === undefined) return p;
  if (isPunct(ch) || isCjkIdeograph(ch)) return p + ch.length;
  let q = p;
  while (q < text.length) {
    const c = String.fromCodePoint(text.codePointAt(q)!);
    if (isSkippable(c) || isPunct(c) || isCjkIdeograph(c)) break;
    q += c.length;
  }
  return q;
}

export type Offset = readonly [number, number];

/** The text as an uncased tokenizer reads it, in lower case without accents, and where each of its characters stands in the text */
function uncasedText(text: string): { plain: string; at: number[] } {
  let plain = '';
  const at: number[] = [];
  let i = 0;
  for (const ch of text) {
    for (const c of ch.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '')) {
      plain += c;
      for (let k = 0; k < c.length; k++) at.push(i);
    }
    i += ch.length;
  }
  at.push(i);
  return { plain, at };
}

/** Where the units before the i-th end in the text. A unit that is only a part of a letter ends where the letter does. */
function endAt(at: readonly number[], i: number): number {
  let j = i;
  while (j < at.length - 1 && at[j] === at[i - 1]) j++;
  return at[j]!;
}

/**
 * Offset [start, end) in the original text for each token. null for special tokens and tokens that cannot be aligned.
 * `uncased`: the tokenizer lowercases and strips accents, so its tokens are found in a text treated the same way.
 */
export function alignTokens(text: string, tokens: readonly string[], uncased = false): (Offset | null)[] {
  if (uncased) {
    const { plain, at } = uncasedText(text);
    return alignTokens(plain, tokens).map((o) => o && [at[o[0]]!, endAt(at, o[1])]);
  }
  const out: (Offset | null)[] = [];
  let p = 0;
  for (const tok of tokens) {
    if (SPECIAL.has(tok)) {
      out.push(null);
      continue;
    }
    while (p < text.length && isSkippable(text[p]!)) p++;
    if (tok === '[UNK]') {
      const start = p;
      p = endOfWord(text, p);
      out.push(p > start ? [start, p] : null);
      continue;
    }
    const piece = tok.startsWith('##') ? tok.slice(2) : tok;
    if (piece.length > 0 && text.startsWith(piece, p)) {
      out.push([p, p + piece.length]);
      p += piece.length;
      continue;
    }
    // If normalization shifted things, look a little further ahead
    const found = piece.length > 0 ? text.indexOf(piece, p) : -1;
    if (found !== -1 && found - p <= 8) {
      out.push([found, found + piece.length]);
      p = found + piece.length;
    } else {
      out.push(null);
    }
  }
  return out;
}

/** The most token types a model has that was not made to be told how words are written (BERT has two) */
export const PLAIN_TYPES = 2;

/**
 * How the word of each token is written and what stands before it, as train/common.py token_types tells it to a model for
 * English. An uncased tokenizer drops both, and they say much about names. 0 to 3 for a word without capitals, with a
 * first one, all in capitals, or with one inside (iPhone), 4 more at the start of a line, 8 more after a gap as between the
 * columns of a table.
 */
export function tokenTypes(text: string, offsets: readonly (Offset | null)[]): number[] {
  const written = new Uint8Array(text.length);
  for (const m of text.matchAll(/[\p{L}\p{M}]+/gu)) {
    const letters = m[0].match(/\p{L}/gu)?.length ?? 0;
    const capitals = m[0].match(/\p{Lu}/gu)?.length ?? 0;
    if (capitals) written.fill(capitals === letters && letters > 1 ? 2 : /^\p{M}*\p{Lu}/u.test(m[0]) ? 1 : 3, m.index, m.index + m[0].length);
  }
  return offsets.map((o) => {
    if (!o) return 0;
    let from = o[0];
    while (from > 0 && /\s/.test(text[from - 1]!)) from--;
    const before = text.slice(from, o[0]);
    return written[o[0]]! + (from === 0 || before.includes('\n') ? 4 : before.includes('\t') || before.length > 1 ? 8 : 0);
  });
}

export interface TokenPrediction {
  offset: Offset | null;
  /** O, B-NAME, I-NAME ... */
  label: string;
  score: number;
}

export interface Entity {
  start: number;
  end: number;
  type: string;
  /** Mean of the token scores */
  score: number;
}

/** Group BIO labels into entities. Adjacent B tags of the same type are joined, since the model sometimes emits B mid-word. */
export function groupEntities(preds: readonly TokenPrediction[]): Entity[] {
  const out: Entity[] = [];
  let cur: { start: number; end: number; type: string; scores: number[] } | null = null;
  const close = () => {
    if (cur) out.push({ start: cur.start, end: cur.end, type: cur.type, score: cur.scores.reduce((a, b) => a + b, 0) / cur.scores.length });
    cur = null;
  };
  for (const t of preds) {
    if (!t.offset) continue;
    if (t.label === 'O' || t.label.length < 3) {
      close();
      continue;
    }
    const bio = t.label[0];
    const type = t.label.slice(2);
    const [start, end] = t.offset;
    if (cur && cur.type === type && (bio === 'I' || start === cur.end)) {
      cur.end = end;
      cur.scores.push(t.score);
      continue;
    }
    close();
    cur = { start, end, type, scores: [t.score] };
  }
  close();
  return out;
}

/** What the model says of one token: the chance of each of its labels, in their order */
export interface TokenChances {
  offset: Offset | null;
  chances: ArrayLike<number>;
}

const WORD = /[\p{L}\p{M}\p{N}]/u;

/**
 * Read the labels word by word instead of token by token, for a language that sets its words apart: the pieces of a word
 * decide together, so that a rare name does not come apart into a name, an address and a name. A mark inside a run without
 * spaces goes with the words on both sides (d.lee@example.com). `lean` above 1 makes 'nothing' win less often.
 */
export function groupWords(text: string, tokens: readonly TokenChances[], labels: readonly string[], lean = 1): Entity[] {
  const kinds = [...new Set(labels.filter((l) => l.length > 2).map((l) => l.slice(2)))];
  const at = kinds.map((k) => [labels.indexOf(`B-${k}`), labels.indexOf(`I-${k}`)] as const);
  const none = labels.indexOf('O');
  interface Word { start: number; end: number; plain: boolean; sums: number[]; none: number; size: number; first: ArrayLike<number>; kind: number; score: number }
  const words: Word[] = [];
  for (const { offset, chances } of tokens) {
    if (!offset) continue;
    const [start, end] = offset;
    if (end <= start) continue;
    const plain = WORD.test(text[start]!);
    let w = words.at(-1);
    if (!w || !plain || !w.plain || w.end !== start) {
      w = { start, end, plain, sums: kinds.map(() => 0), none: 0, size: 0, first: chances, kind: -1, score: 0 };
      words.push(w);
    }
    const size = end - start;
    at.forEach(([b, i], k) => (w.sums[k]! += size * ((chances[b] ?? 0) + (chances[i] ?? 0))));
    w.none += size * chances[none]!;
    w.size += size;
    w.end = end;
  }
  for (const w of words) {
    let best = 0;
    for (let k = 1; k < kinds.length; k++) if (w.sums[k]! > w.sums[best]!) best = k;
    if (w.sums[best]! * lean > w.none) [w.kind, w.score] = [best, w.sums[best]! / w.size];
  }
  words.forEach((w, i) => {
    const [a, b] = [words[i - 1], words[i + 1]];
    if (!w.plain && a && b && a.kind >= 0 && a.kind === b.kind && a.end === w.start && w.end === b.start) [w.kind, w.score] = [a.kind, Math.max(w.score, Math.min(a.score, b.score))];
  });
  const out: Entity[] = [];
  let size = 0;
  words.forEach((w, i) => {
    if (w.kind < 0) return;
    const [b, inner] = at[w.kind]!;
    const last = out.at(-1);
    const before = words[i - 1];
    const goesOn = last && before && before.kind === w.kind && before.end === last.end && (before.end === w.start || (w.first[b] ?? 0) <= (w.first[inner] ?? 0));
    if (goesOn) {
      last.score = (last.score * size + w.score * w.size) / (size + w.size);
      last.end = w.end;
      size += w.size;
    } else {
      out.push({ start: w.start, end: w.end, type: kinds[w.kind]!, score: w.score });
      size = w.size;
    }
  });
  return out;
}

export interface Chunk {
  start: number;
  text: string;
}

/**
 * Split long text into pieces the model can take. Cut at a newline, else a sentence end, else whitespace,
 * so no word is split. Each piece keeps its start offset in the original text.
 */
export function chunkText(text: string, maxChars = 300): Chunk[] {
  const out: Chunk[] = [];
  let s = 0;
  while (s < text.length) {
    let e = Math.min(text.length, s + maxChars);
    if (e < text.length) {
      const window = text.slice(s, e);
      const min = Math.max(1, Math.floor(maxChars / 2));
      const cut =
        lastIndexAfter(window, /\n/g, min) ??
        lastIndexAfter(window, /[.!?。]\s/g, min) ??
        lastIndexAfter(window, /\s/g, min) ??
        // A long line of CSV or JSON without spaces: never through a name if it can be helped
        lastIndexAfter(window, /[,;|"'<>()[\]{}]/g, min);
      if (cut !== null) e = s + cut;
    }
    if (e <= s) e = s + 1;
    const piece = text.slice(s, e);
    if (piece.trim().length > 0) out.push({ start: s, text: piece });
    s = e;
  }
  return out;
}

/** End offset of the last match of re in window, or null if it ends before min. */
function lastIndexAfter(window: string, re: RegExp, min: number): number | null {
  let best: number | null = null;
  for (const m of window.matchAll(re)) {
    const end = m.index + m[0].length;
    if (end >= min) best = end;
  }
  return best;
}
