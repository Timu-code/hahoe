import { describe, expect, it } from 'vitest';
import { MaskSession, type Span } from '@hahoe/core';
import { DEFAULT_TYPES, ko } from '@hahoe/ko';
import { keyOf, spanTitle } from '@hahoe/ui/marks';
import { maskDraft, maskedNote, mappingRows, missedWord, modelStatus, restoreAnswer, segments, typedRuns, withWord, type Choices } from '../src/lib/panel';

const text = '김철수가 010-1234-5678로 연락했다. 김철수는 내일 온다.';
const at = (value: string, type: string, from = 0): Span => {
  const start = text.indexOf(value, from);
  return { start, end: start + value.length, type, source: 'rule', score: 1 };
};
const spans = [at('김철수', 'NAME'), at('010-1234-5678', 'PHONE'), at('김철수', 'NAME', 5)];
const choices = (overrides: [string, boolean][] = []): Choices => ({
  enabled: DEFAULT_TYPES,
  overrides: new Map(overrides),
});

describe('segments', () => {
  const draw = (t: string, found: Span[], c: Choices) => segments(t, found, maskDraft(t, found, c, new MaskSession(ko)).spans);

  it('cuts the masked text into plain runs and found values', () => {
    const segs = draw(text, spans, choices());
    expect(segs.map((s) => s.text).join('')).toBe('[이름1]가 [전화1]로 연락했다. [이름1]는 내일 온다.');
    expect(segs.filter((s) => s.span !== undefined).map((s) => [s.text, s.value, s.label, s.on])).toEqual([
      ['[이름1]', '김철수', '이름', true],
      ['[전화1]', '010-1234-5678', '전화', true],
      ['[이름1]', '김철수', '이름', true],
    ]);
  });

  it('shows every occurrence of a value the user turned off as it is', () => {
    const segs = draw(text, spans, choices([[keyOf(text, spans[0]!), false]]));
    expect(segs.filter((s) => s.text === '김철수').map((s) => s.on)).toEqual([false, false]);
  });

  it('keeps the visible part of a value masked in part in the text', () => {
    const address = '서울 마포구 월드컵북로 396로 와 주세요';
    const s: Span = { start: 0, end: 16, type: 'ADDRESS', source: 'model', score: 0.9 };
    const segs = draw(address, [s], { ...choices(), partial: new Set(['ADDRESS']) });
    expect(segs.map((x) => x.text)).toEqual(['서울 마포구 ', '[주소1]', '로 와 주세요']);
    expect(segs[1]!.value).toBe('월드컵북로 396');
  });
});

describe('typedRuns', () => {
  const marked = (typed: string, c = choices()) => typedRuns(typed, text, spans, maskDraft(text, spans, c, new MaskSession(ko)).spans).filter((r) => r.twin).map((r) => r.text);

  it('marks the masked values in the text as it was typed, and not one that is turned off', () => {
    expect(typedRuns(text, text, spans, maskDraft(text, spans, choices(), new MaskSession(ko)).spans).map((r) => r.text).join('')).toBe(text);
    expect(marked(text)).toEqual(['김철수', '010-1234-5678', '김철수']);
    expect(marked(text, choices([[keyOf(text, spans[0]!), false]]))).toEqual(['010-1234-5678']);
  });

  it('follows the known values while the text changes, before it is scanned again', () => {
    expect(marked(`안녕하세요. ${text}`)).toEqual(['김철수', '010-1234-5678', '김철수']);
    expect(marked('새 글')).toEqual([]);
  });
});

describe('maskDraft', () => {
  it('masks the chosen values and leaves the committed mapping alone', () => {
    const committed = new MaskSession(ko);
    const draft = maskDraft(text, spans, choices(), committed);
    expect(draft.masked).toBe('[이름1]가 [전화1]로 연락했다. [이름1]는 내일 온다.');
    expect(draft.spans.map((s) => s.tag)).toEqual(['[이름1]', '[전화1]', '[이름1]']);
    expect(draft.session.size).toBe(2);
    expect(committed.size).toBe(0);
  });

  it('writes made-up values once asked to, and lists them with the mapping', () => {
    const draft = maskDraft(text, spans, { ...choices(), standIns: true }, new MaskSession(ko));
    const [name, phone] = draft.session.entries.map((e) => e.tag);
    expect(draft.masked).toBe(`${name}가 ${phone}로 연락했다. ${name}는 내일 온다.`);
    expect(phone).toMatch(/^010-0000-\d{4}$/);
    expect(mappingRows(draft.session, true).map((e) => e.tag)).toEqual([name, phone]);
    expect(mappingRows(draft.session, false).map((e) => e.tag)).toEqual(['[이름1]', '[전화1]']);
    expect(restoreAnswer(`${name!.slice(1)} 씨 번호는 ${phone}`, draft.session, draft.session).text).toBe('철수 씨 번호는 010-1234-5678');
  });

  it('gives no placeholder to a value that is turned off', () => {
    const draft = maskDraft(text, spans, choices([[keyOf(text, spans[1]!), false]]), new MaskSession(ko));
    expect(draft.masked).toBe('[이름1]가 010-1234-5678로 연락했다. [이름1]는 내일 온다.');
    expect(draft.session.entries.map((e) => e.type)).toEqual(['NAME']);
  });

  it('masks the types chosen in part only after what stays visible', () => {
    const address = '서울 마포구 월드컵북로 396로 와 주세요';
    const s: Span = { start: 0, end: 16, type: 'ADDRESS', source: 'model', score: 0.9 };
    expect(maskDraft(address, [s], { ...choices(), partial: new Set(['ADDRESS']) }, new MaskSession(ko)).masked).toBe(
      '서울 마포구 [주소1]로 와 주세요',
    );
    expect(maskDraft(address, [s], choices(), new MaskSession(ko)).masked).toBe('[주소1]로 와 주세요');
  });

  it('keeps placeholders from earlier copies', () => {
    const committed = maskDraft(text, spans, choices(), new MaskSession(ko)).session;
    const next = '박민준과 김철수';
    const s = (v: string): Span => ({ start: next.indexOf(v), end: next.indexOf(v) + v.length, type: 'NAME', source: 'model', score: 0.9 });
    expect(maskDraft(next, [s('박민준'), s('김철수')], choices(), committed).masked).toBe('[이름2]과 [이름1]');
  });
});

describe('restoreAnswer', () => {
  const draft = maskDraft(text, spans, choices(), new MaskSession(ko)).session;

  it('uses the draft mapping before anything is copied', () => {
    const r = restoreAnswer('[이름1]가 [전화1]로 다시 연락할 예정입니다.', new MaskSession(ko), draft);
    expect(r.text).toBe('김철수가 010-1234-5678로 다시 연락할 예정입니다.');
    expect(r).toMatchObject({ count: 2, note: '', warn: false });
  });

  it('uses the committed mapping once there is one', () => {
    const committed = new MaskSession(ko);
    committed.tagFor('박민준', 'NAME');
    expect(restoreAnswer('[이름1]', committed, draft).text).toBe('박민준');
  });

  it('names placeholders that are not in the mapping', () => {
    expect(restoreAnswer('[이름9]', new MaskSession(ko), draft).note).toBe('대응표에 없는 자리표시자는 그대로 두었습니다: [이름9]');
  });

  it('counts what was restored, apart from what was left as it was', () => {
    expect(restoreAnswer('[이름1]님, [이름9]님', new MaskSession(ko), draft)).toMatchObject({
      text: '김철수님, [이름9]님',
      count: 1,
      note: '대응표에 없는 자리표시자는 그대로 두었습니다: [이름9]',
      warn: true,
    });
  });

  it('keeps each value apart from the particle that changed after it', () => {
    const { parts, text } = restoreAnswer('오늘 [이름1]은 쉽니다', new MaskSession(ko), draft);
    expect(parts).toEqual([{ text: '오늘 ' }, { text: '김철수는', value: '김철수' }, { text: ' 쉽니다' }]);
    expect(text).toBe('오늘 김철수는 쉽니다');
  });

  it('says when an answer has no placeholders', () => {
    expect(restoreAnswer('감사합니다.', new MaskSession(ko), draft).note).toBe('되돌릴 자리표시자가 없습니다.');
  });

  it('names the values of an earlier text, but not while the text on screen has none of its own', () => {
    const { session } = maskDraft('연락처 010-9999-0000', [{ start: 4, end: 17, type: 'PHONE', source: 'rule', score: 1 }], choices(), draft);
    const next = restoreAnswer('[이름1]님, [전화2]로 연락드리겠습니다. [이름9]', session, session, new Set(['010-9999-0000']));
    expect(next).toMatchObject({
      note: '앞에서 보낸 글의 개인정보가 들어 있습니다. 이 답변에 맞는지 확인하세요: 김철수\n대응표에 없는 자리표시자는 그대로 두었습니다: [이름9]',
      mixed: true,
    });
    expect(restoreAnswer('[이름1]님', session, session, new Set(['김철수', '010-1234-5678']))).toMatchObject({ note: '', mixed: false });
    expect(restoreAnswer('[이름1]님', session, session)).toMatchObject({ note: '', mixed: false });
  });

  it('says nothing for an empty answer', () => {
    expect(restoreAnswer('', new MaskSession(ko), draft)).toEqual({ typed: [], text: '', parts: [], count: 0, note: '', warn: false, mixed: false });
  });
});

describe('missedWord', () => {
  it('takes a word of the text that was not found', () => {
    expect(missedWord(' 내일 ', text, spans)).toBe('내일');
  });

  it('refuses found values, words outside the text, and what the settings could not store', () => {
    for (const word of ['김철', '김철수가', '내', '[이름1]', '', '가 010-1234-5678로']) expect(missedWord(word, text, spans)).toBe('');
    expect(missedWord('하나, 둘', '하나, 둘', [])).toBe('');
    expect(missedWord('가'.repeat(31), '가'.repeat(31), [])).toBe('');
  });

  it('joins the words already there', () => {
    expect(withWord('', '내일')).toBe('내일');
    expect(withWord('탈춤,  한빛상사, ', '내일')).toBe('탈춤, 한빛상사, 내일');
  });
});

describe('spanTitle', () => {
  it('says how a value was found and what a click does', () => {
    expect(spanTitle('김철수', '이름', 'model', 0.934, true)).toBe('김철수\n이름, 탐지 모델이 찾음 (확신도 93%)\n누르면 같은 값을 모두 가리지 않습니다');
    expect(spanTitle('112', '전화', 'rule', 1, false)).toBe('112\n전화, 규칙으로 찾음\n누르면 같은 값을 모두 가립니다');
    expect(spanTitle('탈춤', '비공개', 'user', 1, true)).toContain('항상 가릴 말에 넣은 말');
  });
});

describe('maskedNote', () => {
  it('warns until the model is ready', () => {
    expect(maskedNote(false, 'loading').warn).toBe(true);
    expect(maskedNote(false, 'failed').warn).toBe(true);
    expect(maskedNote(false, 'off')).toEqual({ text: expect.stringContaining('탐지 모델을 꺼 두어'), warn: true });
    expect(maskedNote(false, 'ready').warn).toBe(false);
    expect(maskedNote(true, 'loading')).toEqual({ text: expect.stringContaining('다시 찾는 중'), warn: false });
  });

  it('does not warn while there is no text to check', () => {
    expect(maskedNote(false, 'loading', false, true).warn).toBe(false);
    expect(maskedNote(false, 'failed', false, true).warn).toBe(false);
    expect(maskedNote(false, 'off', false, true).warn).toBe(false);
  });

  it('warns when finding failed, even with the model ready', () => {
    expect(maskedNote(false, 'ready', true)).toEqual({ text: expect.stringContaining('문제가 생겼습니다'), warn: true });
  });
});

describe('modelStatus', () => {
  it('says when the model was turned off, apart from when it failed', () => {
    expect(modelStatus('off')).toMatchObject({ title: '규칙만 사용', state: 'off' });
    expect(modelStatus('off').detail).toContain('이름과 주소는 대부분 놓칩니다');
    expect(modelStatus('failed').state).toBe('error');
  });

  it('says that the model for English is downloaded, and what to do when it could not be', () => {
    expect(modelStatus('loading', true)).toMatchObject({ title: '탐지 모델 준비 중', state: 'busy' });
    expect(modelStatus('loading', true).detail).toContain('데모 사이트에서 받습니다');
    expect(modelStatus('failed', true).detail).toContain('인터넷 연결을 확인하고');
    for (const state of ['loading', 'failed', 'ready', 'off'] as const) expect(modelStatus(state).detail).not.toContain('영어');
  });
});
