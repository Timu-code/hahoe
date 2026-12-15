import { describe, expect, it } from 'vitest';
import { findPlaceholders, mask, MaskSession, placeholdersIn, restorations, restore, type LanguagePack, type Span } from '../src/index';

const pack: LanguagePack = {
  id: 'test',
  label: (t) => ({ NAME: '이름', PHONE: '전화' })[t] ?? '비공개',
  defaultTypes: new Set(['NAME', 'PHONE']),
};

const span = (start: number, end: number, type: string, source: Span['source'], score = 0.9): Span => ({
  start,
  end,
  type,
  source,
  score,
});

describe('mask · restore', () => {
  const text = '홍길동(010-1234-5678)에게 홍길동 건을 전달';
  const spans = [span(0, 3, 'NAME', 'model'), span(4, 17, 'PHONE', 'rule'), span(21, 24, 'NAME', 'model')];

  it('gives the same value the same placeholder, numbered in order of appearance', () => {
    const session = new MaskSession(pack);
    const { masked } = mask(text, spans, session);
    expect(masked).toBe('[이름1]([전화1])에게 [이름1] 건을 전달');
    expect(session.size).toBe(2);
  });

  it('restores placeholders the AI rewrote and leaves unknown ones as they are', () => {
    const session = new MaskSession(pack);
    mask(text, spans, session);
    const r = restore('[이름 1]님께 【전화1】로 연락하고 [이름2]도 확인', session);
    expect(r.text).toBe('홍길동님께 010-1234-5678로 연락하고 [이름2]도 확인');
    expect(r.restored).toBe(2);
    expect(r.unknown).toEqual(['[이름2]']);
  });

  it('restores placeholders that Markdown escaped', () => {
    const session = new MaskSession(pack);
    mask(text, spans, session);
    const answer = String.raw`\[이름1\]님께 \[전화1\]로 연락`;
    expect(placeholdersIn(answer)).toEqual(new Set(['이름1', '전화1']));
    const r = restore(answer, session);
    expect(r.text).toBe('홍길동님께 010-1234-5678로 연락');
    expect(r.restored).toBe(2);
  });

  it('says where each placeholder is, in every form restore reads', () => {
    const answer = '[이름1]님, 【전화 2】와 ［이메일3］ 확인. arr[0]은 아님';
    expect(findPlaceholders(answer)).toEqual([
      { start: 0, end: 5, key: '이름1' },
      { start: 8, end: 14, key: '전화2' },
      { start: 16, end: 22, key: '이메일3' },
    ]);
  });

  it('skips placeholder numbers that the text already holds', () => {
    const session = new MaskSession(pack);
    const source = '안내문 [이름1]와 【이름 2】 자리에 넣을 고객: 홍길동';
    const { masked } = mask(source, [span(29, 32, 'NAME', 'model')], session);
    expect(masked).toBe('안내문 [이름1]와 【이름 2】 자리에 넣을 고객: [이름3]');
    const r = restore('[이름1] 자리에 [이름3]을 넣었습니다', session);
    expect(r.text).toBe('[이름1] 자리에 홍길동을 넣었습니다');
    expect(r.unknown).toEqual(['[이름1]']);
  });

  it('keeps the placeholder a value already has, even if the text now holds it', () => {
    const session = new MaskSession(pack);
    mask('홍길동', [span(0, 3, 'NAME', 'model')], session);
    // The AI answer, pasted back with a new name
    const { masked } = mask('[이름1]님과 김철수', [span(8, 11, 'NAME', 'model')], session);
    expect(masked).toBe('[이름1]님과 [이름2]');
  });

  it('lets the language pack fix the text that follows', () => {
    const withFix: LanguagePack = { ...pack, adjustFollowing: (_v, f) => (f.startsWith('가') ? { length: 1, text: '이' } : null) };
    const session = new MaskSession(withFix);
    mask('홍길동', [span(0, 3, 'NAME', 'model')], session);
    expect(restore('[이름1]가 왔다', session).text).toBe('홍길동이 왔다');
  });

  it('says where each value goes back, the fixed text after it included', () => {
    const withFix: LanguagePack = { ...pack, adjustFollowing: (_v, f) => (f.startsWith('가') ? { length: 1, text: '이' } : null) };
    const session = new MaskSession(withFix);
    mask('홍길동', [span(0, 3, 'NAME', 'model')], session);
    expect(restorations('[이름1]가 \\[이름 1\\]와 [이름9]', session)).toEqual({
      found: [
        { start: 0, end: 6, text: '홍길동이' },
        { start: 7, end: 15, text: '홍길동' },
      ],
      unknown: ['[이름9]'],
    });
  });

  it('rebuilds a mapping from its entries and keeps numbering after them', () => {
    const first = new MaskSession(pack);
    mask(text, spans, first);
    const rebuilt = MaskSession.fromEntries(pack, JSON.parse(JSON.stringify(first.entries)));
    expect(rebuilt.entries).toEqual(first.entries);
    expect(restore('[이름1]에게 [전화1]로', rebuilt).text).toBe('홍길동에게 010-1234-5678로');
    const next = mask('김철수와 홍길동', [span(0, 3, 'NAME', 'model'), span(5, 8, 'NAME', 'model')], rebuilt);
    expect(next.masked).toBe('[이름2]와 [이름1]');
  });

  it('reads the numbers of saved placeholders in time that grows with their length only', () => {
    // A broken one could be split into label and number in many ways, which took quadratic time
    const broken = { tag: `[이름${'9'.repeat(100_000)}`, original: '김', type: 'NAME' };
    const started = performance.now();
    const rebuilt = MaskSession.fromEntries(pack, [broken, { tag: '[이름7]', original: '홍길동', type: 'NAME' }]);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(mask('김철수', [span(0, 3, 'NAME', 'model')], rebuilt).masked).toBe('[이름8]');
  });

  it('escapes the values it puts back when asked, for HTML', () => {
    const session = new MaskSession(pack);
    mask('<김&이>', [span(0, 5, 'NAME', 'model')], session);
    const html = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    expect(restore('<p>[이름1]</p>', session, { escape: html }).text).toBe('<p>&lt;김&amp;이&gt;</p>');
  });

  it('clone leaves the original mapping untouched', () => {
    const session = new MaskSession(pack);
    const copy = session.clone();
    mask(text, spans, copy);
    expect(session.size).toBe(0);
    expect(copy.size).toBe(2);
  });
});
