/**
 * Align tokens to offsets in the original text (BERT WordPiece) and group BIO labels into entities.
 * The transformers.js tokenizer returns no offsets, so we align them ourselves.
 * This model's tokenizer neither lowercases nor strips accents,
 * so token characters match the original text exactly.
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

/** Offset [start, end) in the original text for each token. null for special tokens and tokens that cannot be aligned. */
export function alignTokens(text: string, tokens: readonly string[]): (Offset | null)[] {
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
