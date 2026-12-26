import { describe, expect, it } from 'vitest';
import { findPlaceholders, mask, MaskSession, placeholdersIn, restorations, restore, type LanguagePack, type Span } from '../src/index';

const pack: LanguagePack = {
  id: 'test',
  label: (t) => ({ NAME: '이름', PHONE: '전화' })[t] ?? '비공개',
  defaultTypes: new Set(['NAME', 'PHONE']),
};

/** The same names, also in English, and the year of a birth date left visible when masked in part */
const both: LanguagePack = {
  ...pack,
  labels: (t) => [pack.label(t), ({ NAME: 'NAME', PHONE: 'PHONE' })[t] ?? 'PRIVATE'],
  visiblePart: (t, v) => (t === 'BIRTHDATE' ? (/^\d{4}년 /u.exec(v)?.[0].length ?? 0) : 0),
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

  it('continues after the numbers of an earlier mapping, whose placeholders it does not know', () => {
    const before = new MaskSession(pack);
    mask(text, spans, before);
    const session = new MaskSession({ ...pack, types: ['NAME', 'PHONE'] }, before.numbers).clone();
    expect(session.size).toBe(0);
    expect(restore('[이름1]', session).unknown).toEqual(['[이름1]']);
    expect(session.tagFor('김하늘', 'NAME')).toBe('[이름2]');
    expect(session.numbers).toEqual({ NAME: 2, PHONE: 1 });
  });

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

  it('leaves a backslash that is of the text', () => {
    const session = new MaskSession(pack);
    const { masked } = mask('C:\\Users\\홍길동\\문서', [span(9, 12, 'NAME', 'model')], session);
    expect(masked).toBe('C:\\Users\\[이름1]\\문서');
    expect(restore(masked, session).text).toBe('C:\\Users\\홍길동\\문서');
  });

  it('says where each placeholder is, in every form restore reads', () => {
    const answer = '[이름1]님, 【전화 2】와 ［이메일3］ 확인. arr[0]은 아님';
    expect(findPlaceholders(answer)).toEqual([
      { start: 0, end: 5, key: '이름1' },
      { start: 8, end: 14, key: '전화2' },
      { start: 16, end: 22, key: '이메일3' },
    ]);
  });

  it('continues after the numbers of an earlier mapping when there is a stored one too', () => {
    const session = MaskSession.fromMapping(pack, { format: 'hahoe-mapping', version: 1, entries: [{ type: 'NAME', n: 4, original: '김철수' }] }, { NAME: 2, PHONE: 3 });
    expect(session.numbers).toEqual({ NAME: 4, PHONE: 3 });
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

  it('gives a later value no number that an earlier text holds without a value', () => {
    const session = new MaskSession({ ...pack, types: ['NAME', 'PHONE'] });
    const { masked } = mask('[이름1] 자리에 이름을 적는다', [], session);
    expect(mask('홍길동', [span(0, 3, 'NAME', 'model')], session).masked).toBe('[이름2]');
    expect(restore(masked, session).text).toBe('[이름1] 자리에 이름을 적는다');
    // A number far off, or none of ours, moves nothing
    mask('[이름99999999] [전화 이름7]', [], session);
    expect(session.numbers).toEqual({ NAME: 2 });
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
        { start: 0, end: 6, written: '[이름1]', text: '홍길동이', value: '홍길동' },
        { start: 7, end: 15, written: '\\[이름 1\\]', text: '홍길동', value: '홍길동' },
      ],
      unknown: ['[이름9]'],
    });
  });

  it('names the placeholders left of a type the mapping lacks, where the pack knows the type', () => {
    const knowing: LanguagePack = { ...pack, types: ['NAME', 'PHONE'] };
    const session = new MaskSession(knowing);
    mask('홍길동', [span(0, 3, 'NAME', 'model')], session);
    expect(restore('[이름1], [전화3], [메모1]', session)).toEqual({ text: '홍길동, [전화3], [메모1]', restored: 1, unknown: ['[전화3]'] });
    expect(restore('[이름1]', new MaskSession(knowing)).unknown).toEqual(['[이름1]']);
  });

  it('rebuilds a mapping from what it stored and keeps numbering after it', () => {
    const first = new MaskSession(pack);
    mask(text, spans, first);
    const stored = JSON.parse(JSON.stringify(first.toMapping()));
    expect(stored).toEqual({
      format: 'hahoe-mapping',
      version: 1,
      entries: [
        { type: 'NAME', n: 1, original: '홍길동' },
        { type: 'PHONE', n: 1, original: '010-1234-5678' },
      ],
    });
    const rebuilt = MaskSession.fromMapping(pack, stored);
    expect(rebuilt.entries).toEqual(first.entries);
    expect(restore('[이름1]에게 [전화1]로', rebuilt).text).toBe('홍길동에게 010-1234-5678로');
    const next = mask('김철수와 홍길동', [span(0, 3, 'NAME', 'model'), span(5, 8, 'NAME', 'model')], rebuilt);
    expect(next.masked).toBe('[이름2]와 [이름1]');
  });

  it('reads the mapping older versions stored, in time that grows with its length only', () => {
    // A broken placeholder could be split into label and number in many ways, which took quadratic time
    const broken = { tag: `[이름${'9'.repeat(100_000)}`, original: '김', type: 'NAME' };
    const started = performance.now();
    const rebuilt = MaskSession.fromMapping(pack, [broken, { tag: '[이름7]', original: '홍길동', type: 'NAME' }]);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(rebuilt.toMapping().entries).toEqual([{ type: 'NAME', n: 7, original: '홍길동' }]);
    expect(mask('김철수', [span(0, 3, 'NAME', 'model')], rebuilt).masked).toBe('[이름8]');
  });

  it('leaves out stored entries that are not well formed, and reads anything else as empty', () => {
    const entries = [
      { type: 'NAME', n: 1, original: '홍길동' },
      { type: 'NAME', n: 1, original: '김철수' },
      { type: 'NAME', n: 0, original: '이영희' },
      { type: 'NAME', n: '2', original: '박민준' },
      { type: 'PHONE', n: 2, original: 3 },
    ];
    const rebuilt = MaskSession.fromMapping(pack, { format: 'hahoe-mapping', version: 1, entries });
    expect(rebuilt.toMapping().entries).toEqual([{ type: 'NAME', n: 1, original: '홍길동' }]);
    for (const data of [null, undefined, 'x', {}, { format: 'hahoe-mapping', version: 2, entries }]) {
      expect(MaskSession.fromMapping(pack, data).size).toBe(0);
    }
  });

  it('restores placeholders written in another language, in any case', () => {
    const session = new MaskSession(both);
    mask(text, spans, session);
    expect(restore('[NAME1], [name 1], [Phone1]와 [이름1]', session).text).toBe('홍길동, 홍길동, 010-1234-5678와 홍길동');
    expect(restore('[NAME2]', session)).toEqual({ text: '[NAME2]', restored: 0, unknown: ['[NAME2]'] });
  });

  it('skips numbers the text already holds in any language', () => {
    const session = new MaskSession(both);
    expect(mask('[NAME1]와 홍길동', [span(9, 12, 'NAME', 'model')], session).masked).toBe('[NAME1]와 [이름2]');
    expect(placeholdersIn('[NAME1] [Name 2]')).toEqual(new Set(['name1', 'name2']));
  });

  it('numbers types that share a name apart, so each placeholder stands for one value', () => {
    const session = new MaskSession(pack);
    const r = mask('갑을', [span(0, 1, 'CUSTOM', 'user'), span(1, 2, 'UNKNOWN', 'model')], session);
    expect(r.masked).toBe('[비공개1][비공개2]');
    expect(restore('[비공개2] [비공개1]', MaskSession.fromMapping(pack, session.toMapping())).text).toBe('을 갑');
  });

  it('masks only the part after what the pack leaves visible, for the types asked', () => {
    const birth = '1990년 3월 5일생 홍길동';
    const spans = [span(0, 11, 'BIRTHDATE', 'model'), span(13, 16, 'NAME', 'model')];
    const session = new MaskSession(both);
    const r = mask(birth, spans, session, { partial: new Set(['BIRTHDATE', 'NAME']) });
    expect(r.masked).toBe('1990년 [비공개1]생 [이름1]');
    expect(r.spans.map((s) => [s.start, s.end, s.tag])).toEqual([
      [6, 11, '[비공개1]'],
      [13, 16, '[이름1]'],
    ]);
    expect(restore('1990년 [비공개1]', session).text).toBe('1990년 3월 5일');
    // Without the option, or when the visible part would be all of it, the value is masked whole
    expect(mask(birth, spans, new MaskSession(both)).masked).toBe('[비공개1]생 [이름1]');
    expect(mask('1990년 ', [span(0, 6, 'BIRTHDATE', 'model')], new MaskSession(both), { partial: new Set(['BIRTHDATE']) }).masked).toBe('[비공개1]');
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
