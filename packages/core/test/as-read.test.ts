import { describe, expect, it } from 'vitest';
import { asRead } from '../src/as-read';
import { createDictionaryDetector, createRuleDetector, detectAll, type Detector, type Span } from '../src/index';

/** Finds a value wherever it is written plainly, as the model does */
const finds = (value: string, source: Span['source'] = 'model'): Detector => ({
  name: value,
  source,
  detect: (text) => [...text.matchAll(new RegExp(value, 'g'))].map((m) => ({ start: m.index, end: m.index + m[0].length, type: 'NAME', source, score: 0.9 })),
});
const found = async (text: string, ...detectors: Detector[]) => (await detectAll(text, detectors)).map((s) => text.slice(s.start, s.end));

describe('the text as a reader takes it', () => {
  it.each([
    ['a zero-width space', '홍\u200b길동 씨', '홍길동 씨'],
    ['a soft hyphen', 'minjun\u00ad@example.com', 'minjun@example.com'],
    ['marks of direction around a number', '\u202a010-1234-5678\u202c', '010-1234-5678'],
    ['the file names of a Mac', '홍길동_계약서'.normalize('NFD'), '홍길동_계약서'],
    ['a letter with its accent apart', 'Jose\u0301 x\u030c\u200b', 'José x\u030c'],
    ['full-width letters', '０１０－１２３４ ａ＠ｂ．ｋｒ', '010-1234 a@b.kr'],
    ['other hyphens', '010\u20111234\u22125678', '010-1234-5678'],
    ['blanks that are no spaces', '홍길동\u3164드림\v이만\uf095줄임', '홍길동 드림 이만 줄임'],
    ['an emoji beside a name', '📞홍길동👨‍💻 ❤️최수빈👍🏻', '📞 홍길동 👨💻 ❤ 최수빈 👍🏻'],
    ['a symbol beside a name', '1️⃣홍길동 ①최수빈 ㈜하회→서울', '1 ⃣ 홍길동 ① 최수빈 ㈜ 하회 → 서울'],
  ])('%s', (_, text, read) => {
    expect(asRead(text)?.text).toBe(read);
  });

  it('is the text itself for nearly every text', () => {
    expect(asRead('“홍길동”님, a+b=c <mark@example.com>\t010-1234-5678 … 3·1절 — 50% ₩1,000\r\n★ 이만 😊\n')).toBeNull();
    expect(asRead('สวัสดี')).toBeNull();
  });

  it('gives back the place of each character', () => {
    const pieces = ['홍길동', 'kim', '7', ' ', '\u200b', '\u00ad', '\ufe0f', '📞', '👨‍💻', '★', '①', '홍'.normalize('NFD'), 'e\u0301', '０', '－', '\u2011', '\u3164', '.', '\n', '\ud83d'];
    let seed = 7;
    for (let i = 0; i < 300; i++) {
      let text = '';
      for (let k = 0; k < 8; k++) text += pieces[(seed = (seed * 48271) % 2147483647) % pieces.length];
      const read = asRead(text);
      if (!read) continue;
      let before = 0;
      for (const m of read.text.matchAll(/\S/gu)) {
        const { start, end } = read.back({ start: m.index, end: m.index + m[0].length, type: '', source: 'rule', score: 1 });
        const written = text.slice(start, end);
        expect(asRead(written)?.text ?? written, JSON.stringify(text)).toBe(m[0]);
        expect(start).toBeGreaterThanOrEqual(before);
        before = end;
      }
    }
  });
});

describe('detectAll on characters a reader does not see', () => {
  it('finds a value and leaves the text as it is written', async () => {
    const loose = '홍길동'.normalize('NFD');
    expect(await found(`홍\u200b길동님, 📞홍길동\u200b, ${loose}.pdf`, finds('홍길동'))).toEqual(['홍\u200b길동', '홍길동', loose]);
  });

  it('leaves nothing of two values that only such a character parts', async () => {
    const rules = createRuleDetector([
      { id: 'phone', type: 'PHONE', pattern: '(?<!\\d)010-\\d{4}-\\d{4}(?!\\d)' },
      { id: 'email', type: 'EMAIL', pattern: '[\\w.]+@[\\w.]+\\w' },
    ]);
    expect(await found('010-1234-5678\u200b010-2345-6789 010-34\u200b56-7890', rules)).toEqual(['010-1234-5678', '010-2345-6789', '010-34\u200b56-7890']);
    // Read as one text, the first address runs on into the second
    expect(await found('kim@b.kr\u200blee@b.kr', rules)).toEqual(['kim@b.kr\u200blee', 'b.kr']);
  });

  it('looks for a name inside a word and right after one, and asks the model twice only then', async () => {
    let asked = 0;
    // The model finds no name that starts inside a word
    const model: Detector = { ...finds('(?<![가-힣])홍길동'), detect: (text) => (asked++, finds('(?<![가-힣])홍길동').detect(text)) };
    expect(await found('담당자\u200b홍길동, 부서 홍\u200b길동', model)).toEqual(['홍길동', '홍\u200b길동']);
    expect(asked).toBe(2);
    expect(await found('📞홍길동\u200b, ０１０', model)).toEqual(['홍길동']);
    expect(asked).toBe(3);
  });

  it('masks what is found only in the text as it is, wherever it appears, and leaves a password whole', async () => {
    const label = createRuleDetector([{ id: 'label', type: 'NAME', pattern: '(?<=성명: )[가-힣]{3}(?![가-힣])' }]);
    // Read without the zero-width space, the first name goes on into the next word
    expect(await found('성명: 홍길동\u200b입니다. 홍길동', label)).toEqual(['홍길동', '홍길동']);
    const rules = createRuleDetector([
      { id: 'secret', type: 'SECRET', pattern: '(?<=pw: )\\S+' },
      { id: 'phone', type: 'PHONE', pattern: '(?<!\\d)010-\\d{4}-\\d{4}(?!\\d)' },
    ]);
    expect(await found('pw: 𠮷📞010-1234-5678', rules)).toEqual(['𠮷📞010-1234-5678']);
  });

  it('finds the words of the user in either form', async () => {
    const words = createDictionaryDetector([{ text: '★하회★' }, { text: '비밀' }]);
    expect(await found('이번 ★하회★ 행사의 비\u200b밀', words)).toEqual(['★하회★', '비\u200b밀']);
  });

  it('gives a value found both ways once', async () => {
    const spans = await detectAll('홍길동\u200b 그리고 홍길동', [finds('홍길동', 'rule'), finds('홍길동')]);
    expect(spans.map((s) => [s.start, s.end])).toEqual([[0, 3], [9, 12]]);
  });
});
