/**
 * Made-up Korean texts for the round trip tests: sentences, lists, tables, CSV, JSON, code and loose pieces. They are
 * built from a seed, so a text that fails can be made again. No value in them is anyone's.
 */
import type { Span } from '@hahoe/core';

/** Small seeded generator, so a failing case can be run again */
export function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How a value ends when it is read aloud. Written by hand, so that the tests do not lean on finalSound(). */
type Sound = 'none' | 'rieul' | 'other';
export interface Value {
  value: string;
  type: string;
  sound: Sound;
}
/** A piece of a text: plain, or a value to mask */
export type Part = string | Value;

/** What the texts are made of. Exported so that a longer search can add pieces to the lists. */
export const PIECES = {
  values: {
    NAME: [['홍길동', 'other'], ['길동', 'other'], ['임수빈', 'other'], ['수빈', 'other'], ['김민수', 'none'], ['민수', 'none'], ['박하늘', 'rieul'], ['남궁민', 'other'], ['이 서연', 'other'], ['John Smith', 'none']],
    PHONE: [['010-1234-5678', 'rieul'], ['01023456789', 'none'], ['02-345-6780', 'other'], ['+82 10-3456-7892', 'none']],
    EMAIL: [['gildong.hong@example.com', 'other'], ['minsu_kim@example.net', 'other'], ['a+b@mail.example.com', 'other']],
    ADDRESS: [['서울특별시 마포구 독막로 396', 'other'], ['경기도 성남시 분당구 판교역로 235, 1203호', 'none'], ['중앙로 79', 'none']],
    BIRTHDATE: [['1990년 3월 5일', 'rieul'], ['85년 12월 31일', 'rieul']],
    RRN: [['900305-1234567', 'rieul'], ['010203-3456780', 'other']],
    CARD_NUMBER: [['4111-1111-1111-1111', 'rieul']],
    ACCOUNT_NUMBER: [['123456-78-901234', 'none'], ['110 222 333444', 'none']],
    IP_ADDRESS: [['203.0.113.27', 'rieul']],
    VEHICLE_NUMBER: [['12가 3456', 'other']],
    USER_ID: [['gildong_90', 'other']],
    SECRET: [['Tr0ub4dor&3', 'other'], ['pa$$"w\\1!', 'rieul'], ['-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----', 'none']],
    URL: [['https://example.com/u/gildong?a=1&b=2', 'none']],
    CUSTOM: [['하회전자', 'none'], ['하회', 'none'], ['비밀 [과제] 1', 'rieul'], ['1', 'rieul']],
  } as Record<string, [value: string, sound: Sound][]>,
  /** {NAME} is a value of that type, and (은) after it is 은 or 는, whichever is right for the value. One holds words that only start like a particle. */
  sentences: [
    '{NAME}(이) {PHONE}(으로) 연락했다.', '{NAME}(은) {BIRTHDATE}에 태어났다.', '{NAME}(과) {NAME}(은) 같은 반이다.', '이메일은 {EMAIL}(이에요).',
    '{NAME}님께 {EMAIL}(으로) 보냈고 {NAME}(을) 불렀다.', '성함: {NAME}', '이름: {NAME} / 연락처: {PHONE}', '주소는 {ADDRESS}(이고) 전화는 {PHONE}(이다).',
    '{NAME}(아), 이거 봐. {NAME}(이라고) 했잖아!', '{NAME} 부장님, {NAME} 씨에게 {ACCOUNT_NUMBER}(으로) 입금했습니다.', '{NAME}에게도 말했다. {NAME}의 것이다.',
    '비밀번호는 {SECRET}(이며) 아이디는 {USER_ID}(이야).', '{CUSTOM}(이나) {CUSTOM}(이면) 된다. {CUSTOM}(이지만), {CUSTOM}(이니까)…', '예금주 {NAME}, 국민은행 {ACCOUNT_NUMBER}',
    '{RRN}(은) 주민번호다.', '카드 {CARD_NUMBER}(을) 쓴다.', '차는 {VEHICLE_NUMBER}(이었다).', '{IP_ADDRESS}(으로) 접속하면 {URL}(이) 열린다.', '{CUSTOM}(이랑) {CUSTOM}(은) 비밀이다.',
    '{NAME}이가 왔대. {NAME}님은?', '{CUSTOM}은행, {CUSTOM}가게, {CUSTOM}이메일, {CUSTOM}을지로점', '오늘 날씨가 좋다.', '1. 할 일이 없다', '"{NAME}"(이) 아니라 \'{NAME}\'입니다', '{NAME}({PHONE})', '({NAME}, {EMAIL}, {ADDRESS})',
  ],
  lines: [
    '- {NAME}: {PHONE}', '• {NAME} ({EMAIL})', '1) {NAME}', '| {NAME} | {PHONE} | {ADDRESS} |', '{NAME}\t{PHONE}\t{EMAIL}', '{NAME}  {PHONE}    {ACCOUNT_NUMBER}',
    '{NAME},{PHONE},"{ADDRESS}",{EMAIL}', '"{NAME}","{PHONE}",,1', '{"name": "{NAME}", "phone": "{PHONE}", "tags": [1, "{CUSTOM}"]}', "const owner = '{NAME}'; // {NAME}(이) 고침",
    'login ok user={USER_ID} ip={IP_ADDRESS}', 'redis://:{SECRET}📞{PHONE}@example.com', '성명: {NAME}\u200b입니다. {NAME}', '> **{NAME}** 님: `{SECRET}`', '# {NAME}(과) {NAME}', '/home/{NAME}/문서/{CUSTOM}.txt', '<td>{NAME}</td><td>{PHONE}</td>', '***', '',
  ],
  /** Right next to a value: marks, emoji and others outside the BMP, combining and zero-width characters, full-width digits */
  around: [
    ' ', '  ', '\n', '\t', '\u00a0', '\u3000', '\\', '"', "'", '(', ')', '[', ']', '[[', ']]', '【', '】', '［', '］', '{', '}', '<', '>', '&', '*', '**', '`', '|', ':', ',', '.', '/', '~', '…', '。',
    '😀', '👩‍👩‍👧', '🇰🇷', '𠮷', '\u0301', '\u200b', '\u200d', '\ufeff', '\u2028', '１２３', '㈜', 'ㅋㅋ',
  ],
  /** What looks like a placeholder, whole or in part. {n} is a number. */
  brackets: [
    '[이름{n}]', '[NAME{n}]', '[Name {n}]', '[ 이름 {n} ]', '[[이름{n}]]', '【전화{n}】', '［이메일 {n}］', '\\[이름{n}\\]', '[이름', '이름{n}]', '[이름]', '[{n}]', '[]', '[비공개{n}]', '[이름１]', '[주소 {n}',
  ],
  /** Text that holds a value from above, or a part of one, inside something longer */
  longer: ['임수빈아트', '홍길동전', '새길동', '1010-1234-56789', '02-345-67801', '900305-12345678', 'xgildong.hong@example.comx', '하회마을', '수빈수빈'],
  short: ['', ' ', '\n', '1', '[', ']', '\\', '이', '😀', '\u200b', '{NAME}', '{NAME}(은)', '{PHONE}', '{EMAIL}', '{CUSTOM}', '[이름{n}]'],
};

/** The particles that change with the sound before them: after a final consonant, and after none */
const PARTICLES: Record<string, string> = {
  은: '는', 이: '가', 을: '를', 과: '와', 으로: '로', 이에요: '예요', 이랑: '랑', 이라고: '라고', 이나: '나', 이고: '고', 이며: '며',
  이면: '면', 이지만: '지만', 이니까: '니까', 이었다: '였다', 이다: '다', 이야: '야', 아: '야',
};
const SLOT = new RegExp(`\\{([A-Z_]+)\\}|\\((${Object.keys(PARTICLES).join('|')})\\)|\\{n\\}`, 'gu');

/** The pieces of one text. `bracketsFrom` is the first number in what looks like a placeholder. */
export function madeParts(next: () => number, bracketsFrom = 1): Part[] {
  const upTo = (n: number) => Math.floor(next() * n);
  const pick = <T>(list: readonly T[]): T => list[upTo(list.length)]!;
  // A few values for the whole text, so that one comes many times, and one is inside another (임수빈 and 수빈)
  const pools = new Map<string, Value[]>();
  const valueOf = (type: string): Value => {
    let pool = pools.get(type);
    if (!pool) pools.set(type, (pool = Array.from({ length: 1 + upTo(3) }, () => pick(PIECES.values[type]!)).map(([value, sound]) => ({ value, type, sound }))));
    return pick(pool);
  };
  const fill = (template: string): Part[] => {
    const parts: Part[] = [];
    let last: Value | undefined;
    let at = 0;
    for (const m of template.matchAll(SLOT)) {
      parts.push(template.slice(at, m.index));
      at = m.index + m[0].length;
      const [, type, particle] = m;
      if (type) parts.push((last = valueOf(type)));
      else if (particle) parts.push(last!.sound === 'other' || (last!.sound === 'rieul' && particle !== '으로') ? particle : PARTICLES[particle]!);
      else parts.push(String(bracketsFrom + upTo(3)));
    }
    return [...parts, template.slice(at)];
  };
  const several = (n: number, make: () => Part[], between: () => string) =>
    Array.from({ length: n }, (_, i) => [...(i ? [between()] : []), ...make()]).flat();
  const loose = () => {
    const near = () => (next() < 0.4 ? '' : pick(PIECES.around));
    const what = next();
    if (what < 0.2) return fill(pick(PIECES.brackets));
    if (what < 0.3) return [pick(PIECES.longer)];
    return [near(), valueOf(pick(Object.keys(PIECES.values))), near()];
  };

  const kind = next();
  const parts =
    kind < 0.4 ? several(1 + upTo(4), () => fill(pick(PIECES.sentences)), () => pick([' ', ' ', '\n', '\n\n', '  ']))
    : kind < 0.65 ? several(1 + upTo(5), () => fill(pick(PIECES.lines)), () => '\n')
    : kind < 0.9 ? several(1 + upTo(6), loose, () => (next() < 0.5 ? '' : pick(PIECES.around)))
    : fill(pick(PIECES.short));
  // A quarter of the texts have the line ends of Windows
  const crlf = (s: string) => s.replaceAll('\n', '\r\n');
  return next() < 0.25 ? parts.map((p) => (typeof p === 'string' ? crlf(p) : { ...p, value: crlf(p.value) })) : parts;
}

/** The text, and its values as a detector gives them, or as the words of the user, which have a type of their own */
export function build(parts: readonly Part[], source: Span['source'] = 'model'): { text: string; spans: Span[] } {
  let text = '';
  const spans: Span[] = [];
  for (const p of parts) {
    if (typeof p === 'string') text += p;
    else {
      spans.push({ start: text.length, end: text.length + p.value.length, type: source === 'user' ? 'CUSTOM' : p.type, source, score: 0.9 });
      text += p.value;
    }
  }
  return { text, spans };
}
