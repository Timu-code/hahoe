import type { Detector, Span } from './types';

/** 규칙 하나. 언어 팩의 JSON 파일에 적는다. */
export interface RuleSpec {
  id: string;
  type: string;
  /** 정규식 본문. u 플래그로 컴파일한다. */
  pattern: string;
  flags?: string;
  /** 이 번호의 캡처 그룹만 가린다(예: "성명: 홍길동"에서 이름만). */
  group?: number;
  /** 검증 함수 이름(체크섬 등) */
  validate?: string;
  /** 기본 0.9 */
  score?: number;
  /** 검증에 실패해도 남길 때의 점수. 없으면 버린다. */
  invalidScore?: number;
  /** 앞쪽 window 글자 안에 이 낱말 중 하나가 있어야 한다. */
  context?: { before: string[]; window: number };
  /** 설명(사람이 읽는 용도) */
  note?: string;
}

export type Validator = (value: string) => boolean;

export function createRuleDetector(
  specs: readonly RuleSpec[],
  validators: Readonly<Record<string, Validator>> = {},
  name = 'rules',
): Detector {
  const compiled = specs.map((spec) => {
    if (spec.validate && !validators[spec.validate]) {
      throw new Error(`규칙 ${spec.id}: 검증 함수 "${spec.validate}"가 없습니다`);
    }
    let flags = spec.flags ?? '';
    for (const f of spec.group ? 'gud' : 'gu') if (!flags.includes(f)) flags += f;
    return { spec, re: new RegExp(spec.pattern, flags) };
  });

  return {
    name,
    source: 'rule',
    detect(text) {
      const out: Span[] = [];
      for (const { spec, re } of compiled) {
        for (const m of text.matchAll(re)) {
          let start = m.index;
          let value = m[0];
          if (spec.group) {
            const range = m.indices?.[spec.group];
            const g = m[spec.group];
            if (!range || g === undefined) continue;
            start = range[0];
            value = g;
          }
          if (value.length === 0) continue;
          if (spec.context) {
            const before = text.slice(Math.max(0, start - spec.context.window), start);
            if (!spec.context.before.some((w) => before.includes(w))) continue;
          }
          let score = spec.score ?? 0.9;
          if (spec.validate && !validators[spec.validate]!(value)) {
            if (spec.invalidScore === undefined) continue;
            score = spec.invalidScore;
          }
          out.push({ start, end: start + value.length, type: spec.type, source: 'rule', score });
        }
      }
      return out;
    },
  };
}

export interface DictionaryEntry {
  text: string;
  type?: string;
}

/** 사용자가 직접 등록한 말을 모두 찾는다. */
export function createDictionaryDetector(entries: readonly DictionaryEntry[], defaultType = 'CUSTOM'): Detector {
  const words = entries
    .map((e) => ({ text: e.text.trim(), type: e.type ?? defaultType }))
    .filter((e) => e.text.length > 0);
  return {
    name: 'dictionary',
    source: 'user',
    detect(text) {
      const out: Span[] = [];
      for (const w of words) {
        let i = text.indexOf(w.text);
        while (i !== -1) {
          out.push({ start: i, end: i + w.text.length, type: w.type, source: 'user', score: 1 });
          i = text.indexOf(w.text, i + w.text.length);
        }
      }
      return out;
    },
  };
}
