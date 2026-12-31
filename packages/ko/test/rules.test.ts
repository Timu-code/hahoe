import type { Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import {
  brnChecksum,
  createKoRuleDetector,
  ipv4,
  luhn,
  notFuture,
  notPlaceholder,
  randomToken,
  rrnChecksum,
} from '../src/index';

// Test numbers: fake values that only pass the checksum.
const RRN = '900101-1234568';
const BRN = '123-45-67891';
const CARD = '4111-1111-1111-1111';

describe('validators', () => {
  it('resident registration number checksum', () => {
    expect(rrnChecksum(RRN)).toBe(true);
    expect(rrnChecksum('900101-1234567')).toBe(false);
  });
  it('business registration number checksum', () => {
    expect(brnChecksum(BRN)).toBe(true);
    expect(brnChecksum('123-45-67890')).toBe(false);
  });
  it('Luhn', () => {
    expect(luhn(CARD)).toBe(true);
    expect(luhn('4111-1111-1111-1112')).toBe(false);
  });
  it('birthdate not in the future', () => {
    expect(notFuture('1998년 4월 22일')).toBe(true);
    expect(notFuture('1998.04.22')).toBe(true);
    expect(notFuture('19980422')).toBe(true);
    expect(notFuture('98년 4월 22일')).toBe(true);
    expect(notFuture('2099년 1월 5일')).toBe(false);
    expect(notFuture('2099-01-05')).toBe(false);
  });

  it('stand-ins and generated keys', () => {
    expect(notPlaceholder('s3cr3t-Pa55')).toBe(true);
    expect(notPlaceholder('password')).toBe(false);
    expect(notPlaceholder('<your-password>')).toBe(false);
    expect(randomToken('Q7W2E9R4T6Y1U3I8')).toBe(true);
    expect(randomToken('abababababababab')).toBe(false);
  });

  it('IPv4', () => {
    expect(ipv4('192.168.0.1')).toBe(true);
    expect(ipv4('999.1.1.1')).toBe(false);
  });
});

const detector = createKoRuleDetector();
const found = (text: string) =>
  (detector.detect(text) as Span[]).map((s) => ({
    type: s.type,
    value: text.slice(s.start, s.end),
    score: s.score,
  }));

describe('Korean rules', () => {
  it.each([
    ['주민번호 ' + RRN + ' 입니다', 'RRN', RRN],
    ['번호는 9001011234568이고', 'RRN', '9001011234568'],
    ['번호는 900101.1234568이고', 'RRN', '900101.1234568'],
    ['번호는 900101 1234568이고', 'RRN', '900101 1234568'],
    ['주민번호 900101.1234567', 'RRN', '900101.1234567'],
    ['주민등록번호: 900101 · 3234567', 'RRN', '900101 · 3234567'],
    ['생년월일: 210101-3123456', 'RRN', '210101-3123456'],
    ['생년월일 210101 3123456', 'RRN', '210101 3123456'],
    ['생년월일: 900101-5123456', 'ALIEN_ID', '900101-5123456'],
    ['생년월일 900101.5123456', 'ALIEN_ID', '900101.5123456'],
    ['연락처·카드번호: 010-1234-5678·4111-1111-1111-1111', 'CARD_NUMBER', '4111-1111-1111-1111'],
    ['010-1234-5678 4111 1111 1111 1111', 'CARD_NUMBER', '4111 1111 1111 1111'],
    ['순번·계좌번호: 0001·123456-78-901234', 'ACCOUNT_NUMBER', '123456-78-901234'],
    ['순번·계좌번호: 0001·123456 78 901234', 'ACCOUNT_NUMBER', '123456 78 901234'],
    ['순번 법인카드번호\n010 4111-1111-1111-1111', 'CARD_NUMBER', '4111-1111-1111-1111'],
    ['생 년 월 일: 210101 3123456', 'RRN', '210101 3123456'],
    ['생 년 월 일: 900101 5123456', 'ALIEN_ID', '900101 5123456'],
    ['운전면허번호·생년월일: 11-23-123456-78·19900304', 'DRIVER_LICENSE', '11-23-123456-78'],
    ['신분증,주민등록번호,계좌번호\n여권,,\n주민등록증,8805062345678,110-234-567890', 'RRN', '8805062345678'],
    ['신분증,주민등록번호,계좌번호\n여권,,\n주민등록증,8805062345678,110-234-567890', 'ACCOUNT_NUMBER', '110-234-567890'],
    ['주민번호,구분\n210101-3123456,A\n계좌번호,구분\n123456-78-901234,B\n654321-87-432109,C', 'ACCOUNT_NUMBER', '654321-87-432109'],
    ['주민번호는 9001013234567이에요', 'RRN', '9001013234567'],
    ['900101 3234567이 제 주민번호예요', 'RRN', '900101 3234567'],
    ['외국인등록번호 900101.5234567', 'ALIEN_ID', '900101.5234567'],
    ['외국인 900101-5234567', 'ALIEN_ID', '900101-5234567'],
    ['연락처 010-1234-5678로', 'PHONE', '010-1234-5678'],
    ['휴대폰 01012345678', 'PHONE', '01012345678'],
    ['사무실 02-123-4567', 'PHONE', '02-123-4567'],
    ['연락처 +82 10-1234-5678로', 'PHONE', '+82 10-1234-5678'],
    ['연락처 +821012345678', 'PHONE', '+821012345678'],
    ['연락처 (+82) 10 1234 5678', 'PHONE', '(+82) 10 1234 5678'],
    ['연락처 +82 (0)10-1234-5678', 'PHONE', '+82 (0)10-1234-5678'],
    ['사무실 +82-2-123-4567', 'PHONE', '+82-2-123-4567'],
    ['메일 kim.minsu+test@example.co.kr 로', 'EMAIL', 'kim.minsu+test@example.co.kr'],
    ['카드 ' + CARD + ' 결제', 'CARD_NUMBER', CARD],
    ['사업자 ' + BRN, 'BRN', BRN],
    ['국민은행 123456-78-901234로 입금', 'ACCOUNT_NUMBER', '123456-78-901234'],
    ['면허 11-12-123456-12', 'DRIVER_LICENSE', '11-12-123456-12'],
    ['여권번호 M123A4567', 'PASSPORT', 'M123A4567'],
    ['서버 192.168.10.24 접속', 'IP_ADDRESS', '192.168.10.24'],
    ['차량 12가 3456 출차', 'VEHICLE_NUMBER', '12가 3456'],
    ['성명: 김서연, 학년: 2', 'NAME', '김서연'],
    ['생년월일: 1990. 1. 1.', 'BIRTHDATE', '1990. 1. 1.'],
    ['생일은 1990-03-15이에요', 'BIRTHDATE', '1990-03-15'],
    ['1999년 4월 2일 대전에서 태어났어요', 'BIRTHDATE', '1999년 4월 2일'],
    ['저 98년 4월 22일생이에요', 'BIRTHDATE', '98년 4월 22일'],
    ['나는 96년 5월 23일이니까 언니야', 'BIRTHDATE', '96년 5월 23일'],
    ['나도 A형인데', 'ATTRIBUTE', 'A형'],
    ['걔는 불교 믿는대', 'ATTRIBUTE', '불교'],
    ['친구가 다니는 빛금교회는', 'ATTRIBUTE', '빛금교회'],
    ['경영학과 졸업', 'MAJOR', '경영학과'],
    ['항공과 1학년이네', 'MAJOR', '항공과'],
    ['유효기간: 09/27', 'CARD_EXPIRY', '09/27'],
    ['VISA ending 5246, exp 11/28', 'CARD_EXPIRY', '11/28'],
    ['CVC: 381', 'CVC', '381'],
    ['여권번호: C1234567', 'PASSPORT', 'C1234567'],
    ['카드 소유자: HONG SEOYEON', 'NAME', 'HONG SEOYEON'],
    ['성명: NGUYEN VAN AN (응우옌 반 안)', 'NAME', 'NGUYEN VAN AN'],
    ['영문명 HAN JIWOO', 'NAME', 'HAN JIWOO'],
    ['등록번호 00482913 / 혈액형', 'GENERIC_ID', '00482913'],
    ['공동현관 비밀번호는 #7429* 이고', 'SECRET', '#7429*'],
    ['spring.datasource.password=Bl4ckC@t!2026', 'SECRET', 'Bl4ckC@t!2026'],
    ['카뱅 1030 74 9996747이에요', 'ACCOUNT_NUMBER', '1030 74 9996747'],
    ['706 358 773722 광주은행 맞지?', 'ACCOUNT_NUMBER', '706 358 773722'],
    ['국민은행 123456.78.901234로 입금', 'ACCOUNT_NUMBER', '123456.78.901234'],
    ['국민은행 123456.78-901234로 입금', 'ACCOUNT_NUMBER', '123456.78-901234'],
    ['우리은행 1002-123.456789', 'ACCOUNT_NUMBER', '1002-123.456789'],
    ['농협 123-4567-8901.2026년 개설', 'ACCOUNT_NUMBER', '123-4567-8901'],
    ['계좌는 110·234·567890입니다.', 'ACCOUNT_NUMBER', '110·234·567890'],
    ['카드 4111.1111.1111.1111로 결제', 'CARD_NUMBER', '4111.1111.1111.1111'],
    ['카드 3782·822463·10005', 'CARD_NUMBER', '3782·822463·10005'],
    ['면허 12.34.567890.12', 'DRIVER_LICENSE', '12.34.567890.12'],
    ['01 우 7182번호 차 보이면', 'VEHICLE_NUMBER', '01 우 7182'],
    ['내 아이디 써. calbison12, 나 여기 단골', 'USER_ID', 'calbison12'],
    ['"loginId":"sunny_day07"', 'USER_ID', 'sunny_day07'],
    ['login failed user=quiet_owl22', 'USER_ID', 'quiet_owl22'],
    ['Card VALID THRU 08/29', 'CARD_EXPIRY', '08/29'],
    ['나 기독교라서 주말엔 시간이 없어', 'ATTRIBUTE', '기독교'],
    ['저는 무교라 직접 가진 못했어요', 'ATTRIBUTE', '무교'],
    ['한 분이 이슬람이라 급식을 따로 챙겨요', 'ATTRIBUTE', '이슬람'],
    ['제가 독실한 천주교 집안이라', 'ATTRIBUTE', '천주교'],
    ['저 새빛교회 다녔었는데', 'ATTRIBUTE', '새빛교회'],
    ['저희 은혜교회 청년부 모임', 'ATTRIBUTE', '은혜교회'],
    ['1994년 3월 8일, 31살이에요', 'BIRTHDATE', '1994년 3월 8일'],
    ['생년월일: 900101', 'BIRTHDATE', '900101'],
    ['홍길동(생년월일 900101)님', 'BIRTHDATE', '900101'],
    ['생년월일(6자리): 051224', 'BIRTHDATE', '051224'],
    ['생 년 월 일 : 900101', 'BIRTHDATE', '900101'],
    ['생년월일은 900101이고 남자입니다', 'BIRTHDATE', '900101'],
    ['주민번호 앞자리 900101', 'BIRTHDATE', '900101'],
    ['생년월일 900101-1', 'BIRTHDATE', '900101'],
    ['900101생 홍길동', 'BIRTHDATE', '900101'],
    ['홍길동(900101 출생)', 'BIRTHDATE', '900101'],
    ['생년월일 6자리: 900101', 'BIRTHDATE', '900101'],
    ['[생년월일] 900101', 'BIRTHDATE', '900101'],
    ['{"생년월일": "900101"}', 'BIRTHDATE', '900101'],
    ['생년월일\n900101\n연락처', 'BIRTHDATE', '900101'],
    ['생년월일\t900101\t개발팀', 'BIRTHDATE', '900101'],
    ['민증 앞자리 900101이에요', 'BIRTHDATE', '900101'],
    ['1990.1.1 (만 35세)', 'BIRTHDATE', '1990.1.1'],
    ['quietfox31에 디엠 보내 줘', 'USER_ID', 'quietfox31'],
    ['sunnyhill07로 하면 되고 비번은 따로 알려줄게', 'USER_ID', 'sunnyhill07'],
    ['번호판은 12 러 3456일 거예요', 'VEHICLE_NUMBER', '12 러 3456'],
  ])('%s → %s', (text, type, value) => {
    expect(found(text)).toContainEqual(expect.objectContaining({ type, value }));
  });

  it('keeps a hyphenated RRN with a bad checksum at a lower score (issued since October 2020)', () => {
    const [r] = found('900101-3234567');
    expect(r).toMatchObject({ type: 'RRN', score: 0.8 });
  });

  it.each([
    ['13 digits with a bad checksum', '주문번호 9001011234567'],
    ['a date and an order number', '접수 261230 1234567'],
    ['a date and an order number at a 주민센터', '주민센터 접수 261230.1234567'],
    ['no month and day', '주민번호 991332.1234567'],
    ['a short date and time beside a bank word', '입금 26.12.30.1530 확인'],
    ['a date and time with both marks beside a bank word', '입금 2026.12.30-1530 확인'],
    ['card-like number failing Luhn', '코드 4111-1111-1111-1112'],
    ['a date and time with dots beside a bank word', '입금 2026.12.30.1530 확인'],
    ['an amount beside a bank word', '입금 12,345,678.9012 확인'],
    ['number without an account word', '문서번호 123456-78-901234'],
    ['product code without a passport word', '모델 M123A4567 재고'],
    ['a number of another country', '문의 +1 10-1234-5678'],
    ['numbers with units', '15주 1000원'],
    ['label without a colon', '담당자 변경 요청'],
    ['date', '2024-01-15 회의'],
    ['date of an incident', '2026년 12월 3일 발생한 장애'],
    ['meeting date', '회의는 2026년 1월 5일입니다'],
    ['a disease, not a blood type', 'A형 독감에 걸렸어'],
    ['religions in an essay', '불교와 기독교가 근대 교육에 끼친 영향'],
    ['a landmark', '명동성당 건축 사진'],
    ['maths and science', '수학과 과학 교육'],
    ['with parents', '부모님과 다니긴 했는데'],
    ['a clinic', '이비인후과 들렀다 갈게요'],
    ['a date without a card word', '12/15(월) 14:00 회의'],
    ['a password field set to YES', '(using password: YES)'],
    ['the word password alone', '비밀번호를 잊어버렸어요'],
    ['a type annotation', 'interface User { password: string; }'],
    ['a field name', 'user.password_hash = bcrypt.hash(pw)'],
    ['a constant name', 'const PASSWORD_MIN_LENGTH = 8;'],
    ['a default value', 'login(user_id, password=None)'],
    ['an environment variable', 'password: process.env.DB_PASS'],
    ['a hidden password', 'password: ********'],
    ['a coupon date', '유효한 쿠폰은 12/25까지예요'],
    ['a user agent', 'user agent mozilla5 브라우저'],
    ['a birthday party in the future', '생일 파티는 2099년 12월 20일에 해요'],
    ['a future date labeled as a birthdate', '생년월일: 2099.01.05'],
    ['six digits that are no date', '생년월일: 991399'],
    ['the date something happened', '사고 발생일: 241205'],
    ['a coupon for a birthday', '쿠폰번호 241205 생일 할인 10%'],
    ['six digits with no word about birth', '주문 900101 확인 부탁드립니다'],
    ['an amount after a birthday', '생일 101010원 할인'],
    ['six digits before another word with 생', '제품 900101 생수 두 상자'],
    ['a tracking number', '송장번호 5512 3344 6677 보내드릴게요'],
    ['a firmware version', '펌웨어 버전 1.0.2.48'],
    ['a hex trace id', '"traceId":"a1b2c3d4e5f60718"'],
    ['a file name near 로그인', '로그인 화면 report2024.pdf 확인'],
    ['a story about a religion', '불교 이야기를 다룬 책'],
    ['days, not a plate', '12가 3456일 동안 기다렸다'],
  ])('does not match: %s', (_, text) => {
    expect(found(text)).toEqual([]);
  });
});

// Keys are joined from pieces at run time, so secret scanners do not take this file for leaked keys.
// Every value is made up.
const k = (...parts: string[]) => parts.join('');
const BODY = 'R4nd0mT3stV4lu3Qz8Lm2Xc7Vb1Nk6Hj9Gf5Ds';
const KEYS = {
  openai: k('sk-', 'proj-', BODY),
  anthropic: k('sk-', 'ant-api03-', BODY),
  github: k('gh', 'p_', BODY.slice(0, 36)),
  githubFine: k('github', '_pat_', '11AB2CD3EF4', BODY),
  aws: k('AK', 'IA', 'Q7W2E9R4T6Y1U3I8'),
  google: k('AI', 'za', BODY.slice(0, 35)),
  slack: k('xo', 'xb-', '1234567890-', BODY),
  stripe: k('sk', '_live_', BODY),
  huggingface: k('h', 'f_', BODY.slice(0, 34)),
};
const JWT = k('eyJhbGciOiJIUzI1NiJ9', '.', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', '.', 'dBjftJeZ4CVPmB92K27uhbUJU1p1rwW1gFWFOEjXk');
const PEM_BODY = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASC\nBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj\n';
const PRIVATE_KEY = k('-----BEGIN ', 'PRIVATE KEY-----\n', PEM_BODY, '-----END ', 'PRIVATE KEY-----');

describe('keys and tokens', () => {
  it.each(Object.entries(KEYS))('finds a %s key', (_, key) => {
    expect(found(`OPENAI_API_KEY=${key}\n`)).toContainEqual(expect.objectContaining({ type: 'SECRET', value: key }));
  });

  it.each([
    ['a JWT in a header', `Authorization: ${JWT}`, JWT],
    ['a private key block', `키가 안 맞아요\n${PRIVATE_KEY}\n어디가 틀렸죠?`, PRIVATE_KEY],
    [
      'a private key inside a JSON string',
      `"private_key": "${PRIVATE_KEY.replaceAll('\n', '\\n')}\\n",`,
      PRIVATE_KEY.replaceAll('\n', '\\n'),
    ],
    ['a password in a database address', 'DATABASE_URL=postgres://app_user:Xk9#mQ2vL7@db.internal:5432/shop', 'Xk9#mQ2vL7'],
    ['a password with no user', 'REDIS_URL=redis://:r3d1sPa55@10.0.0.7:6379/0', 'r3d1sPa55'],
    ['a password in a MongoDB address', k('mongodb+srv://admin:Mng0-Pw88', '@cluster0.ab1cd.mongodb.net/'), 'Mng0-Pw88'],
    ['an OAuth token in JSON', '"access_token": "ya29.a0AfBbyC7Qm2Xn5Lp8Rt4Vw6Yz1"', 'ya29.a0AfBbyC7Qm2Xn5Lp8Rt4Vw6Yz1'],
    ['a client secret in YAML', 'client_secret: 8f2kq9Zt3LmX7vB1nC4h', '8f2kq9Zt3LmX7vB1nC4h'],
    ['a token after a Korean label', '토큰: 7Gh2kLp9QzX4mN8vB3cR 넣었는데 401이 나요', '7Gh2kLp9QzX4mN8vB3cR'],
    [
      'a bearer token in curl',
      'curl -H "Authorization: Bearer 9f8e7d6c5b4a39281706f5e4d3c2b1a0" https://api.example.com',
      '9f8e7d6c5b4a39281706f5e4d3c2b1a0',
    ],
    ['basic auth', 'Authorization: Basic dXNlcjpwYXNzd29yZDEyMw==', 'dXNlcjpwYXNzd29yZDEyMw=='],
    ['an OpenSSH key', k('-----BEGIN OPENSSH ', 'PRIVATE KEY-----\n', PEM_BODY, '-----END OPENSSH ', 'PRIVATE KEY-----')],
  ])('finds %s', (_, text, value = text) => {
    expect(found(text)).toContainEqual(expect.objectContaining({ type: 'SECRET', value }));
  });

  it.each([
    ['a stand-in key', 'OPENAI_API_KEY=sk-xxxxxxxxxxxxxxxxxxxxxxxx'],
    ['a key named in words', 'api_key = "sk-your-api-key-here-1234567890"'],
    ['the AWS example key', k('aws_access_key_id = AK', 'IAIOSFODNN7EXAMPLE')],
    ['a key of one letter repeated', k('token: gh', 'p_', 'a'.repeat(36))],
    ['a word ending in sk-', 'task-1234567890abcdefghijklmn'],
    ['a git commit', 'commit 9e1f4c2a7b3d5e6f8091a2b3c4d5e6f708192a3b'],
    ['a SHA-256 hash', 'sha256: 3f9c2a7e81d44b6a9e0f2c5d7a1b8e443f9c2a7e81d44b6a9e0f2c5d7a1b8e44'],
    ['a package integrity hash', '"integrity": "sha512-Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4=="'],
    ['a certificate', '-----BEGIN CERTIFICATE-----\nMIIDdzCCAl+gAwIBAgIEAgAAuTANBgkqhkiG9w0BAQUFADBa\n-----END CERTIFICATE-----'],
    ['a public key', '-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu1SU\n-----END PUBLIC KEY-----'],
    ['the start of a JWT alone', 'header는 eyJhbGciOiJIUzI1NiJ9 이렇게 시작해요'],
    ['a stand-in password in an address', 'postgres://user:password@localhost:5432/db'],
    ['a password placeholder in an address', 'mysql://root:<password>@127.0.0.1/app'],
    ['an address with no password', 'https://github.com/Timu-code/hahoe'],
    ['a secret from the environment', 'secret: process.env.CLIENT_SECRET'],
    ['a secret from CI', 'token: ${{ secrets.GITHUB_TOKEN }}'],
    ['a token limit', 'max_tokens: 4096, max_token=4096'],
    ['a token type', '"token_type": "Bearer", "expires_in": 3599'],
    ['bearer in a sentence', 'Bearer authentication is described in RFC 6750'],
    ['a named stand-in token', 'Authorization: Bearer YOUR_ACCESS_TOKEN_123'],
    ['a Hugging Face function', 'hf_hub_download(repo_id="Timu-code/hahoe-ko-pii-ner")'],
  ])('does not match: %s', (_, text) => {
    expect(found(text).filter((f) => f.type === 'SECRET')).toEqual([]);
  });
});

describe('long input', () => {
  // A pasted hash, token or minified file is one long run of characters. Every rule has to stay
  // close to linear on it, or the page freezes.
  it.each([
    ['letters before 1@', 'a'.repeat(100_000) + '1@'],
    ['letters and underscores', 'a_'.repeat(50_000) + '9'],
    ['digits', '1'.repeat(100_000)],
    ['dotted digits', '1.'.repeat(50_000)],
    ['an id label and letters', '아이디 ' + 'a'.repeat(100_000) + '1@'],
    ['a key prefix and letters', 'sk-' + 'a1'.repeat(50_000)],
    ['JWT-like parts', 'eyJ' + 'a.eyJ'.repeat(25_000)],
    ['a token label and letters', 'token=' + 'a1'.repeat(50_000)],
    ['a password label and blanks', '비밀번호' + ' '.repeat(50_000) + '(새)'],
    ['an id label and blank lines', '사번' + '\n'.repeat(50_000) + '@'],
    ['a name label and blanks', '이름' + ' '.repeat(50_000) + '(새)'],
    ['bearer and letters', 'Bearer ' + 'a1'.repeat(50_000)],
    ['a scheme and letters', 'postgres://' + 'a'.repeat(100_000)],
    ['a private key line and letters', '-----BEGIN PRIVATE KEY-----' + 'A'.repeat(100_000)],
  ])('stays fast on %s', (_, text) => {
    const started = performance.now();
    createKoRuleDetector().detect(text);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('columns of a table', () => {
  const values = (text: string) => found(text).map((s) => `${s.type} ${s.value}`);

  it.each([
    ['이름,사번\n홍길동,482913\n김철수,20190412', ['GENERIC_ID 482913', 'GENERIC_ID 20190412']],
    ['부서\t사원번호\n영업\tA-1021\n인사\tA-1022', ['GENERIC_ID A-1021', 'GENERIC_ID A-1022']],
    ['| 부서 | 생년월일 |\n|---|---|\n| 영업 | 900102 |', ['BIRTHDATE 900102']],
    ['부서,비밀번호\n영업,moon#22a\n인사,(없음)', ['SECRET moon#22a']],
    ['"부서","우편번호"\n"영업, 1팀","04524"\n', ['ZIPCODE 04524']],
    ['부서,주민번호\n영업,900101.1234567\n인사,9102022234567', ['RRN 900101.1234567', 'RRN 9102022234567']],
    ['부서,외국인등록번호\n영업,-\n인사,910202 6234567', ['ALIEN_ID 910202 6234567']],
    ['부서;계좌번호\r\n영업;3333012345678\r\n', ['ACCOUNT_NUMBER 3333012345678']],
  ])('finds what is under a head: %j', (text, expected) => {
    expect([...new Set(values(text))].sort()).toEqual(expected.sort());
  });

  it.each(['부서,수량\n영업,482913', '사번과 부서, 이름을 적어 주세요.\n영업, 482913', '부서,사번\n\n영업부에서 482913'])('leaves the rest alone: %j', (text) => {
    expect(values(text)).toEqual([]);
  });
});

describe('labels and quotes', () => {
  const values = (text: string) => [...new Set(found(text).map((s) => `${s.type} ${s.value}`))];

  it('keeps a surname whole', () => {
    expect(values("Name: Mary Jane O'Neill")).toEqual(["NAME Mary Jane O'Neill"]);
    expect(values('Name: Anne Marie de la Cruz')).toEqual(['NAME Anne Marie de la Cruz']);
  });

  it('takes a password with spaces whole, and no hint in its place', () => {
    expect(values('비밀번호: "푸른 호수 1739"')).toEqual(['SECRET 푸른 호수 1739']);
    expect(values("비번은 '바다 1739'입니다")).toEqual(['SECRET 바다 1739']);
    expect(values('비밀번호: "8자리 이상 입력"')).toEqual([]);
  });
});
