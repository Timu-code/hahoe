import { escapeRe, fromEarlier, mask, MaskSession, restore, type Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { finalSound, ko } from '../src/index';

/** Every place the values are in, as a detector would give them */
const spans = (text: string, values: Record<string, string>, source: Span['source'] = 'model'): Span[] =>
  Object.entries(values).flatMap(([value, type]) =>
    [...text.matchAll(new RegExp(escapeRe(value), 'gu'))].map((m) => ({ start: m.index, end: m.index + value.length, type, source, score: 0.9 })),
  );

function session() {
  const s = new MaskSession(ko);
  s.standIns = true;
  return s;
}

const shownFor = (s: MaskSession, original: string) => s.entries.find((e) => e.original === original)!.shown!;

describe('values of an earlier text in an answer', () => {
  const spanOf = (text: string, value: string, type: string): Span => ({ start: text.indexOf(value), end: text.indexOf(value) + value.length, type, source: 'model', score: 0.9 });

  it('tells a value from one it is a part of', () => {
    const s = new MaskSession(ko);
    mask('1990년 1월 5일', [spanOf('1990년 1월 5일', '1월 5일', 'BIRTHDATE')], s);
    mask('2000년 11월 5일', [spanOf('2000년 11월 5일', '11월 5일', 'BIRTHDATE')], s);
    expect(fromEarlier('2000년 [생년월일1]', s, new Set(['11월 5일']))).toEqual(['1월 5일']);
    expect(fromEarlier('2000년 [생년월일2]', s, new Set(['11월 5일']))).toEqual([]);
  });

  it('knows a made-up name of this text that the AI broke over two lines', () => {
    const s = session();
    mask('홍길동입니다', [spanOf('홍길동입니다', '홍길동', 'NAME')], s);
    const [surname, given] = [shownFor(s, '홍길동').slice(0, 1), shownFor(s, '홍길동').slice(1)];
    expect(fromEarlier(`${surname}\n${given}님`, s, new Set(['홍길동']))).toEqual([]);
    expect(fromEarlier(`${surname}${given}님`, s, new Set(['김민지']))).toEqual(['홍길동']);
  });
});

describe('stand-ins', () => {
  const text = '홍길동이 010-1234-5678로 연락했고 hong@naver.com을 남겼다. 홍길동은 내일 온다.';
  const values = { 홍길동: 'NAME', '010-1234-5678': 'PHONE', 'hong@naver.com': 'EMAIL' };

  it('writes made-up values that read naturally, and restores them', () => {
    const s = session();
    const { masked } = mask(text, spans(text, values), s);
    expect(masked).toMatch(/^([가-힣]{3})이 010-0000-\d{4}로 연락했고 mail1@example\.com을 남겼다\. \1은 내일 온다\.$/u);
    expect(masked).not.toMatch(/홍길동|1234-5678|naver/u);
    expect(restore(masked, s)).toEqual({ text, restored: 4, unknown: [] });
  });

  it('ends a made-up name in the same kind of sound, so the particles stay right', () => {
    for (const name of ['홍길동', '김철수', '이한결', '박지민', '남궁민수', '길동', '영희']) {
      const s = session();
      const { masked } = mask(name, spans(name, { [name]: 'NAME' }), s);
      expect(masked).not.toBe(name);
      expect(finalSound(masked), `${name} → ${masked}`).toBe(finalSound(name));
      expect(masked.length).toBe(name.length === 2 ? 2 : 3);
    }
  });

  it('finds the names an AI shortened: the given name, and the surname before a title', () => {
    const s = session();
    mask(text, spans(text, values), s);
    const [surname, given] = [shownFor(s, '홍길동')[0], shownFor(s, '홍길동').slice(1)];
    for (const [answer, original] of [
      [`${given} 씨, 안녕하세요.`, '길동 씨, 안녕하세요.'],
      [`${given}님에게는 말했다`, '길동님에게는 말했다'],
      [`${given}이가 왔다`, '길동이가 왔다'],
      [`${surname} 고객님께`, '홍 고객님께'],
      [`${surname}씨는`, '홍씨는'],
      [`${surname} ${given} 부장`, '홍길동 부장'],
      [`안녕하세요, ${surname}${given}입니다`, '안녕하세요, 홍길동입니다'],
    ] as const) {
      expect(restore(answer, s).text, answer).toBe(original);
    }
  });

  it('leaves words that only look like a shortened name', () => {
    const s = session();
    mask(text, spans(text, values), s);
    const [surname, given] = [shownFor(s, '홍길동')[0], shownFor(s, '홍길동').slice(1)];
    for (const answer of [`${given}빌딩`, `새${given}`, `${surname} 가루`, `${surname}치`, `예${surname} 고객`, `박${surname}${given}에게`]) {
      expect(restore(answer, s).text, answer).toBe(answer);
    }
  });

  it('finds phone numbers and addresses however they are written', () => {
    const s = session();
    mask(text, spans(text, values), s);
    const last = shownFor(s, '010-1234-5678').slice(-4);
    for (const form of [`0100000${last}`, `010 0000 ${last}`, `010.0000.${last}`, `+82 10-0000-${last}`, `+82-10-0000-${last}`, `(010) 0000-${last}`, `+82 (0)10-0000-${last}`]) {
      expect(restore(`전화 ${form}.`, s).text, form).toBe('전화 010-1234-5678.');
    }
    expect(restore('<MAIL1@Example.com>', s).text).toBe('<hong@naver.com>');
    expect(restore('안내_mail1@example.com_2부.txt', s).text).toBe('안내_hong@naver.com_2부.txt');
    // ChatGPT's copy button writes Markdown
    expect(restore(String.raw`이메일(mail1\@example.com), 010\-0000\-${last}`, s).text).toBe('이메일(hong@naver.com), 010-1234-5678');
    // A bracket around the whole number is not part of it
    expect(restore(`연락처(010-0000-${last})와 (+82 10-0000-${last})`, s).text).toBe('연락처(010-1234-5678)와 (010-1234-5678)');
    for (const other of [`010-0000-${last}5`, 'mail12@example.com', 'xmail1@example.com', 'mail1@example.com.kr']) {
      expect(restore(other, s).restored, other).toBe(0);
    }
  });

  it('keeps the way a phone number is written', () => {
    for (const [value, form] of [
      ['01012345678', /^0100000\d{4}$/],
      ['02-123-4567', /^010-0000-\d{4}$/],
      ['+82 10-1234-5678', /^\+82 10-0000-\d{4}$/],
    ] as const) {
      const s = session();
      const { masked } = mask(value, spans(value, { [value]: 'PHONE' }), s);
      expect(masked).toMatch(form);
      expect(restore(masked, s).text).toBe(value);
    }
  });

  it('gives a placeholder where there is no made-up value to give', () => {
    const source = 'John Smith, 민, 900101-1234567, 내선 1234';
    const s = session();
    const { masked } = mask(source, spans(source, { 'John Smith': 'NAME', 민: 'NAME', '900101-1234567': 'RRN', '내선 1234': 'PHONE' }), s);
    expect(masked).toBe('[이름1], [이름2], [주민번호1], [전화1]');
    expect(restore(masked, s).text).toBe(source);
  });

  it('gives the given name alone the made-up given name of the same person', () => {
    for (const source of ['홍길동 과장이 왔다. 길동은 웃었다.', '길동이 왔다. 홍길동 과장이 웃었다.']) {
      const s = session();
      const whole = source.indexOf('홍길동');
      const alone = source.search(/(?<!홍)길동/u);
      const at = (start: number, length: number): Span => ({ start, end: start + length, type: 'NAME', source: 'model', score: 0.9 });
      const { masked } = mask(source, [at(whole, 3), at(alone, 2)], s);
      expect(shownFor(s, '홍길동').slice(1)).toBe(shownFor(s, '길동'));
      expect(restore(masked, s).text).toBe(source);
    }
  });

  it('never picks a name or a number that is in the text', () => {
    const plain = session();
    mask(text, spans(text, values), plain);
    const [name, phone] = [shownFor(plain, '홍길동'), shownFor(plain, '010-1234-5678')];
    const source = `${text} 담당 ${name}, ${name[0]} 부장, 뒷자리 ${phone.slice(-4)}`;
    const s = session();
    const { masked } = mask(source, spans(source, values), s);
    expect(shownFor(s, '홍길동').slice(1)).not.toBe(name.slice(1));
    expect(shownFor(s, '홍길동')[0]).not.toBe(name[0]);
    expect(restore(masked, s).text).toBe(source);
  });

  it('keeps hundreds of people apart, and says so when a shortened name could be two of them', () => {
    const s = session();
    const people = Array.from({ length: 300 }, (_, i) => `${'홍이신한전'[i % 5]}${String.fromCharCode(0xac00 + i * 28)}${'가각갈'[i % 3]}`);
    const source = people.join('\n');
    const { masked } = mask(source, spans(source, Object.fromEntries(people.map((p) => [p, 'NAME']))), s);
    const written = masked.split('\n');
    expect(new Set(written).size).toBe(300);
    expect(restore(masked, s).text).toBe(source);
    const given = written[0]!.slice(1);
    expect(restore(`${given} 씨`, s)).toEqual({ text: `${given} 씨`, restored: 0, unknown: [given] });
  });

  it('gives two phones other last digits also when they are written differently, as those tell them apart', () => {
    const s = session();
    const phones = Array.from({ length: 1500 }, (_, i) => `${i % 2 ? '+82 10' : '010'}-${1000 + i}-1234`);
    const source = phones.join('\n');
    const { masked } = mask(source, spans(source, Object.fromEntries(phones.map((p) => [p, 'PHONE']))), s);
    const made = s.entries.flatMap((e) => (e.shown ? [e.shown.slice(-4)] : []));
    expect(made.length).toBeGreaterThan(1000);
    expect(new Set(made).size).toBe(made.length);
    expect(restore(masked, s).text).toBe(source);
  });

  it('masks a list of thousands of people in a moment', () => {
    const [surnames, given] = ['김이박최정강조윤장임', '민서지현수영준하은도윤재성우진예채유경'];
    const at = (start: number, value: string, type: string): Span => ({ start, end: start + value.length, type, source: 'rule', score: 1 });
    let source = '';
    const found: Span[] = [];
    for (let i = 0; i < 3000; i++) {
      const values = {
        NAME: `${surnames[i % 10]}${given[Math.floor(i / 10) % 19]}${given[Math.floor(i / 190) % 19]}`,
        PHONE: `010-${1000 + ((i * 7919) % 9000)}-${1000 + ((i * 5171) % 9000)}`,
        EMAIL: `user${i}@naver.com`,
      };
      for (const [type, value] of Object.entries(values)) {
        found.push(at(source.length, value, type));
        source += `${value}\t`;
      }
      source += '\n';
    }
    const s = session();
    const begun = performance.now();
    const { masked } = mask(source, found, s);
    // It took 26 seconds when every value searched the whole text again
    expect(performance.now() - begun).toBeLessThan(3000);
    expect(restore(masked, s).text).toBe(source);
  });

  it('leaves its own names alone when a draft of the AI is masked once more, unless the user picks them', () => {
    const s = session();
    const { masked } = mask(text, spans(text, values), s);
    const name = shownFor(s, '홍길동');
    const found = spans(masked, { [name]: 'NAME' });
    expect(mask(masked, found, s)).toEqual({ masked, spans: [] });
    expect(s.size).toBe(3);
    expect(mask(masked, spans(masked, { [name]: 'CUSTOM' }, 'user'), s).masked).toContain('[비공개1]');
  });

  it('masks others in a later text, who have a common family name or the given name that was made up', () => {
    const s = session();
    // Every made-up family name in use
    for (let i = 0; i < 40; i++) s.tagFor(`${'이한전'[i % 3]}${String.fromCharCode(0xac00 + i * 28)}${'가각갈'[i % 3]}`, 'NAME');
    for (const surname of '김이박최정강조윤장임한오서신권황안송전홍') {
      const later = `${surname} 부장님도 왔다`;
      const { masked } = mask(later, spans(later, { [surname]: 'NAME' }), s);
      expect(masked, later).not.toContain(later);
      expect(restore(masked, s).text).toBe(later);
    }
    const given = s.entries[0]!.shown!.slice(1);
    const later = `박${given} 과장이 왔다. ${given} 씨는 웃었다.`;
    const at = [later.indexOf(given) - 1, later.lastIndexOf(given)];
    const found = at.map((start, i): Span => ({ start, end: start + given.length + 1 - i, type: 'NAME', source: 'model', score: 0.9 }));
    const { masked } = mask(later, found, s);
    expect(masked).not.toContain(given);
    expect(restore(masked, s).text).toBe(later);
  });

  it('puts a name back over the lines it was written on, and keeps a space out as before', () => {
    const s = session();
    mask(text, spans(text, values), s);
    const name = shownFor(s, '홍길동');
    for (const line of ['\n', '\r\n', '\u2028']) expect(restore(`담당 ${name[0]}${line}${name.slice(1)} 님`, s).text).toBe(`담당 홍${line}길동 님`);
    expect(restore(`${name[0]} ${name.slice(1)} 님`, s).text).toBe('홍길동 님');
  });

  it('reads placeholders and made-up values alike, whichever is written now', () => {
    const s = new MaskSession(ko);
    expect(mask(text, spans(text, values), s).masked).toContain('[이름1]이');
    s.standIns = true;
    const name = mask(text, spans(text, values), s).masked.slice(0, 3);
    s.standIns = false;
    expect(mask(text, spans(text, values), s).masked).toContain('[이름1]이');
    expect(restore(`[이름1]과 ${name}`, s).text).toBe('홍길동과 홍길동');
  });

  it('stores the made-up values, and takes them in from a file unless they stand for someone else', () => {
    const s = session();
    const { masked } = mask(text, spans(text, values), s);
    const stored = JSON.parse(JSON.stringify(s.toMapping())) as unknown;
    expect(restore(masked, MaskSession.fromMapping(ko, stored)).text).toBe(text);
    expect(restore(masked, s.clone()).text).toBe(text);

    const plain = new MaskSession(ko);
    mask(text, spans(text, values), plain);
    expect(plain.adopt(stored)).toEqual({ added: 0, clashes: 0 });
    expect(restore(masked, plain).text).toBe(text);

    const other = session();
    other.tagFor('임꺽정', 'NAME');
    other.tagFor('성춘향', 'NAME');
    const shown = shownFor(other, '성춘향');
    const clash = { format: 'hahoe-mapping', version: 1, entries: [{ type: 'NAME', n: 9, original: '이몽룡', shown }] };
    expect(other.adopt(clash)).toEqual({ added: 0, clashes: 1 });
  });

  it('never lets one made-up value stand for two people, whatever a stored mapping holds', () => {
    const entry = (n: number, original: string, shown?: string, type = 'NAME') => ({ type, n, original, ...(shown && { shown }) });
    const mapping = (...entries: object[]) => ({ format: 'hahoe-mapping', version: 1, entries });
    const twice = mapping(entry(1, '홍길동', '김도윤'), entry(2, '박영희', '김도윤'));
    const plain = MaskSession.fromMapping(ko, mapping(entry(1, '홍길동'), entry(2, '박영희')));
    expect(plain.adopt(twice)).toEqual({ added: 0, clashes: 1 });
    expect(plain.entries.some((e) => e.shown)).toBe(false);
    expect(restore('김도윤 씨', MaskSession.fromMapping(ko, twice)).text).toBe('홍길동 씨');
    for (const odd of [entry(1, '서울 마포구', '김도윤', 'ADDRESS'), entry(1, '홍길동', '.*'), entry(1, '홍길동', '김')]) {
      expect(restore('김도윤 씨와 김 부장', MaskSession.fromMapping(ko, mapping(odd))).restored).toBe(0);
    }
    const same = MaskSession.fromMapping(ko, mapping(entry(1, '홍길동', '[이름1]')));
    same.standIns = true;
    expect(mask('홍길동', [{ start: 0, end: 3, type: 'NAME', source: 'model', score: 1 }], same).masked).toBe('[이름1]');
  });

  it('leaves everyday words before and around titles and particles', () => {
    const s = session();
    // Every surname and given name in use
    for (let i = 0; i < 120; i++) s.tagFor(`${'이한전'[i % 3]}${String.fromCharCode(0xac00 + i * 28)}${'가각갈'[i % 3]}`, 'NAME');
    for (const answer of [
      '정회원과 준회원, 조 대표와 전 대표', '이 고객님은 신 고객입니다', '한 고객이 두 회원에게', '정교수와 조교수', '예나 지금이나',
      '최고의 선택', '지우고 다시 쓰세요', '임원은 회의에', '서 있는 사람', '오이 씨를 심고', '강사장비', '문 이사와 배 부장',
      '심사원이 심사장에 왔다', '박사 학위를 받았다', '임대리점과 오전무료', '표 대리 구매', '우리 편 대표가 봉사원에게', '연회장에서', '어린이 용 고객 안내',
      '통화 함 고객 부재', '하지 마 대리님', '추석과 태도, 엄마와 탁자', '옥상과 맹물, 염려와 곽티슈', '류머티즘 환자와 빙판', '제갈량과 독고다이',
    ]) {
      expect(restore(answer, s).text, answer).toBe(answer);
    }
  });
});
