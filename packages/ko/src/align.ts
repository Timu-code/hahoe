/**
 * 토큰을 원문 위치에 맞추고(BERT WordPiece), BIO 라벨을 개체로 묶는다.
 * transformers.js 토크나이저는 위치(offset)를 돌려주지 않아서 직접 맞춘다.
 * 이 모델의 토크나이저는 소문자 변환·악센트 제거를 하지 않으므로
 * 토큰 글자가 원문 글자와 그대로 같다.
 */

const SPECIAL = new Set(['[CLS]', '[SEP]', '[PAD]', '[MASK]']);

/** BERT의 문장부호 판정: ASCII 기호 전체와 유니코드 P 범주 */
function isPunct(ch: string): boolean {
  const cp = ch.codePointAt(0)!;
  if ((cp >= 33 && cp <= 47) || (cp >= 58 && cp <= 64) || (cp >= 91 && cp <= 96) || (cp >= 123 && cp <= 126)) {
    return true;
  }
  return /\p{P}/u.test(ch);
}

/** BERT가 한 글자씩 떼어 내는 한자 */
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

/** 정규화가 지우거나 공백으로 바꾸는 글자: 공백, 제어 문자, 서식 문자 */
const isSkippable = (ch: string) => /[\s\p{Cc}\p{Cf}�]/u.test(ch);

/** [UNK]는 낱말 하나 전체를 대신한다. 낱말 끝 위치를 찾는다. */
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

/** 토큰마다 원문 위치 [start, end). 특수 토큰이나 맞출 수 없는 토큰은 null. */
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
    // 정규화 차이로 어긋났을 때 조금 앞까지 찾아본다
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
  /** 토큰 점수 평균 */
  score: number;
}

/** BIO 라벨을 개체로 묶는다. 붙어 있는 같은 종류의 B는 하나로 이어 붙인다(모델이 낱말 중간에 B를 내는 경우). */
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
 * 긴 글을 모델에 넣을 크기로 자른다. 줄바꿈 → 문장 끝 → 공백 순서로 자를 곳을 찾아
 * 낱말 중간이 잘리지 않게 한다. 각 조각은 원문에서의 시작 위치를 갖는다.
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
        lastIndexAfter(window, /\s/g, min);
      if (cut !== null) e = s + cut;
    }
    if (e <= s) e = s + 1;
    const piece = text.slice(s, e);
    if (piece.trim().length > 0) out.push({ start: s, text: piece });
    s = e;
  }
  return out;
}

/** window 안에서 re가 마지막으로 맞는 곳의 끝 위치. min보다 앞이면 null. */
function lastIndexAfter(window: string, re: RegExp, min: number): number | null {
  let best: number | null = null;
  for (const m of window.matchAll(re)) {
    const end = m.index + m[0].length;
    if (end >= min) best = end;
  }
  return best;
}
