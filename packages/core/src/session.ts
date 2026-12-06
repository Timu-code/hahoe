import type { LanguagePack, Span } from './types';

export interface Entry {
  tag: string;
  original: string;
  type: string;
}

/**
 * 원래 값 ↔ 자리표시자 대응표. 같은 값은 같은 자리표시자를 받는다.
 * 메모리에만 있고, 어디에도 저장하지 않는다.
 */
export class MaskSession {
  private readonly byTag = new Map<string, Entry>();
  private readonly byValue = new Map<string, string>();
  private readonly counters = new Map<string, number>();

  constructor(readonly pack: LanguagePack) {}

  tagFor(original: string, type: string): string {
    const key = `${type}\u0000${original}`;
    const found = this.byValue.get(key);
    if (found) return found;
    const label = this.pack.label(type);
    const n = (this.counters.get(label) ?? 0) + 1;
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

/** spans 자리를 자리표시자로 바꾼다. 번호는 글에 나오는 순서대로 붙는다. */
export function mask(text: string, spans: readonly Span[], session: MaskSession): MaskResult {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  const used: MaskedSpan[] = [];
  for (const s of sorted) {
    if (s.start < pos) continue; // 겹침은 mergeSpans에서 정리해야 한다
    const tag = session.tagFor(text.slice(s.start, s.end), s.type);
    out += text.slice(pos, s.start) + tag;
    pos = s.end;
    used.push({ ...s, tag });
  }
  return { masked: out + text.slice(pos), spans: used };
}

export interface RestoreResult {
  text: string;
  restored: number;
  /** 대응표에 없는 자리표시자 */
  unknown: string[];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * AI 답변 속 자리표시자를 원래 값으로 되돌린다.
 * AI가 바꿔 쓴 모양([이름 1], 【이름1】, ［이름1］)도 찾는다.
 */
export function restore(text: string, session: MaskSession): RestoreResult {
  const labels = [...new Set(session.entries.map((e) => session.pack.label(e.type)))];
  if (labels.length === 0) return { text, restored: 0, unknown: [] };
  labels.sort((a, b) => b.length - a.length);
  const re = new RegExp(`[\\[［【]\\s*(${labels.map(escapeRe).join('|')})\\s*(\\d+)\\s*[\\]］】]`, 'gu');

  let out = '';
  let pos = 0;
  let restored = 0;
  const unknown: string[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const entry = session.lookup(m[1]!, Number(m[2]));
    if (!entry) {
      unknown.push(m[0]);
      continue;
    }
    out += text.slice(pos, m.index) + entry.original;
    pos = m.index + m[0].length;
    restored++;
    const fix = session.pack.adjustFollowing?.(entry.original, text.slice(pos));
    if (fix) {
      out += fix.text;
      pos += fix.length;
      re.lastIndex = pos;
    }
  }
  return { text: out + text.slice(pos), restored, unknown };
}
