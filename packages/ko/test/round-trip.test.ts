import { createDictionaryDetector, detectAll, escapeRe, lockMapping, mask, MaskSession, mergeSpans, restore, spreadSpans, unlockMapping, type Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { adjustFollowing, createKoRuleDetector, DEFAULT_TYPES, ko, koInEnglish } from '../src/index';
import { build, madeParts, random } from './made-texts';

interface Mode {
  /** Values where the generator put them, as a detector (default) or as words of the user, or what the rules and a dictionary find */
  found?: 'user' | 'rules';
  standIns?: boolean;
  partial?: boolean;
  english?: boolean;
}
const MODES: [string, Mode][] = [
  ['placeholders', {}],
  ['placeholders for the words of the user', { found: 'user' }],
  ['placeholders for what the rules find', { found: 'rules' }],
  ['placeholders in English', { english: true, found: 'rules' }],
  ['addresses and birth dates masked in part', { partial: true }],
  ['made-up values', { standIns: true }],
  ['made-up values for what the rules find, in part', { standIns: true, partial: true, found: 'rules' }],
];

const words = createDictionaryDetector(['하회전자', '하회', '수빈', '비밀 [과제] 1'].map((text) => ({ text })));
const rules = createKoRuleDetector();
const detectors = [words, rules];
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PASSWORD = 'made-up password';

/** Texts masked one after the other in one mapping, as the messages of a chat are */
async function maskAll(seed: number, mode: Mode) {
  const next = random(seed);
  const session = new MaskSession(mode.english ? koInEnglish : ko);
  session.standIns = !!mode.standIns;
  const partial = mode.partial ? new Set(['ADDRESS', 'BIRTHDATE']) : undefined;
  const texts = 1 + Math.floor(next() * 3);
  const done: { text: string; masked: string; values: number }[] = [];
  for (let i = 0; i < texts; i++) {
    // In a later text, what only looks like a placeholder must not have the number of a value masked before
    const { text, spans } = build(madeParts(next, texts > 1 ? 900 : 1), mode.found === 'user' ? 'user' : 'model');
    const found = mode.found === 'rules' ? (await detectAll(text, detectors)).filter((s) => DEFAULT_TYPES.has(s.type)) : spans;
    const r = mask(text, found, session, { partial });
    done.push({ text, masked: r.masked, values: r.spans.length });
  }
  return { session, done };
}

describe('round trip', () => {
  it.each(MODES)('gives every character back: %s', async (_, mode) => {
    let values = 0;
    for (let seed = 1; seed <= 75; seed++) {
      const { session, done } = await maskAll(seed, mode);
      const saved: unknown = JSON.parse(JSON.stringify(session.toMapping()));
      const taken = new MaskSession(ko);
      expect(taken.adopt(saved).clashes, `seed ${seed}`).toBe(0);
      const sessions: Record<string, MaskSession> = {
        'the same mapping': session,
        'a copy of it': session.clone(),
        'saved and loaded': MaskSession.fromMapping(ko, saved),
        'loaded on an English screen': MaskSession.fromMapping(koInEnglish, saved),
        'taken in by another mapping': taken,
        'locked in a file': MaskSession.fromMapping(ko, await unlockMapping(await lockMapping(session.toMapping(), PASSWORD, 1), PASSWORD)),
      };
      for (const { text, masked, values: n } of done) {
        values += n;
        for (const [way, s] of Object.entries(sessions)) expect(restore(masked, s).text, `seed ${seed}, ${way}`).toBe(text);
        // An AI that only writes something before and after
        const around = (t: string) => `네, 정리했습니다.\n\n${t}\n\n더 필요한 것이 있으면 말씀해 주세요.`;
        expect(restore(around(masked), session).text, `seed ${seed}, between sentences`).toBe(around(text));
        // The formatted copy the extension writes
        expect(restore(escapeHtml(masked), session, { escape: escapeHtml }).text, `seed ${seed}, as HTML`).toBe(escapeHtml(text));
      }
    }
    // The texts must hold something to mask, or this would say nothing
    expect(values).toBeGreaterThan(200);
  });

  it('masks all that the rules and the words of the user find in the text as it is written', async () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const { text } = build(madeParts(random(seed)));
      // Without the text as a reader takes it, which detectAll looks through as well
      const asIs = mergeSpans(text, [...(await words.detect(text)), ...spreadSpans(text, mergeSpans(text, await rules.detect(text)))]);
      const covered = new Uint8Array(text.length);
      for (const s of await detectAll(text, detectors)) covered.fill(1, s.start, s.end);
      const left = asIs.flatMap((s) => [...text.slice(s.start, s.end).matchAll(/[\p{L}\p{N}]/gu)].filter((m) => !covered[s.start + m.index]));
      expect(left.map((m) => m[0]).join(''), `seed ${seed}`).toBe('');
    }
  });

  it('changes nothing but the particle after a value, wherever the value is', () => {
    const types = ['NAME', 'PHONE', 'ADDRESS', 'CUSTOM', 'SECRET', 'CVC'];
    for (let seed = 1; seed <= 1000; seed++) {
      const next = random(seed);
      const { text } = build(madeParts(next));
      const at = Array.from({ length: 6 }, () => Math.floor(next() * (text.length + 1))).sort((a, b) => a - b);
      const spans = [0, 2, 4].map((i): Span => ({ start: at[i]!, end: at[i + 1]!, type: types[Math.floor(next() * types.length)]!, source: 'model', score: 0.9 }));
      const session = new MaskSession(ko);
      const { masked, spans: used } = mask(text, spans, session);
      let expected = '';
      let pos = 0;
      let shift = 0;
      for (const s of used) {
        const value = text.slice(s.start, s.end);
        shift += s.tag.length - value.length;
        const fix = adjustFollowing(value, masked.slice(s.end + shift));
        expected += text.slice(pos, s.start) + value + (fix?.text ?? '');
        pos = s.end + (fix?.length ?? 0);
      }
      expect(restore(masked, session).text, `seed ${seed}`).toBe(expected + text.slice(pos));
    }
  });

  /** Texts masked one after the other with these values, and what comes back for each */
  function back(texts: string[], values: Record<string, string>, standIns = false): string[] {
    const session = new MaskSession(ko);
    session.standIns = standIns;
    const pattern = new RegExp(Object.keys(values).map(escapeRe).join('|'), 'gu');
    const masked = texts.map((text) => {
      const spans = [...text.matchAll(pattern)].map((m): Span => ({ start: m.index, end: m.index + m[0].length, type: values[m[0]]!, source: 'model', score: 0.9 }));
      return mask(text, spans, session).masked;
    });
    return masked.map((m) => restore(m, session).text);
  }

  // Each of these was found by a longer search
  it.each<[what: string, texts: string[], values: Record<string, string>]>([
    ['a backslash right before a value', ['C:\\Users\\홍길동\\문서'], { 홍길동: 'NAME' }],
    ['the particle after letters that are read out one by one', ['LG는 하회와 다르다'], { LG: 'CUSTOM', 하회: 'CUSTOM' }],
    ['the particle after a name in Latin letters', ['Mark는 왔고 Jane은 갔다'], { Mark: 'NAME', Jane: 'NAME' }],
    ['the particle after an address that ends in .kr', ['hong@example.co.kr은 회사 메일이다'], { 'hong@example.co.kr': 'EMAIL' }],
    ['the particle after a date that is read with 일 at its end', ['생년월일 1990.03.05을 적는다'], { '1990.03.05': 'BIRTHDATE' }],
    ['text like a placeholder that a later value gets', ['[이름1]은 누구야?', '홍길동이 왔다'], { 홍길동: 'NAME' }],
  ])('gives back %s', (_, texts, values) => {
    expect(back(texts, values)).toEqual(texts);
  });

  // Not fixed: 부산로 3명 of an answer has to become 부산으로 3명
  it.fails('gives back the rest of a word that only looks like a particle', () => {
    expect(back(['율곡로 12에서 만나자'], { 율곡: 'CUSTOM' })).toEqual(['율곡로 12에서 만나자']);
  });

  it.each<[what: string, texts: string[], values: Record<string, string>]>([
    ['a given name with an ending after it', ['수빈이면 된다. 수빈이었다.'], { 수빈: 'NAME' }],
    ['a given name with a word for a person joined to it', ['민수네 집에서 수빈쌤을 봤다'], { 민수: 'NAME', 수빈: 'NAME' }],
    ['a given name with a laugh joined to it', ['수빈ㅋㅋ 왔어?'], { 수빈: 'NAME' }],
    ['an address with a mark joined to it', ['hong@example.org_백업'], { 'hong@example.org': 'EMAIL' }],
    ['someone else with the family name that was made up', ['홍길동이 왔다', '김 부장님도 왔다'], { 홍길동: 'NAME' }],
    ['a given name on its own when the made-up ones run out in a later text', ['은솔\n수빈', '서율\n윤현율\n우율\n이진율\n한지율\n영율\n정은술\n김나율\n박다율'], Object.fromEntries(['은솔', '수빈', '서율', '윤현율', '우율', '이진율', '한지율', '영율', '정은술', '김나율', '박다율'].map((n) => [n, 'NAME']))],
    ['a given name on its own once the made-up ones run out', ['서율\n윤현율\n우율\n이진율\n한지율\n영율\n정은솔\n은솔'], Object.fromEntries(['서율', '윤현율', '우율', '이진율', '한지율', '영율', '정은솔', '은솔'].map((n) => [n, 'NAME']))],
  ])('gives back, with made-up values, %s', (_, texts, values) => {
    expect(back(texts, values, true)).toEqual(texts);
  });
});
