/**
 * Type names follow the labels of the NER model (hahoe-ko-pii-ner, which keeps those of atonlee/koelectra-ko-pii-ner).
 * BRN (business registration number) and CUSTOM (user dictionary) come only from rules and the user, and NATIONAL_ID only
 * from what reads English (packages/en).
 * MAJOR is split off the model's ATTRIBUTE (refine.ts) so that it can stay visible by default.
 * Values are the Korean names used in placeholders, e.g. NAME → [이름1].
 */
export const LABELS: Readonly<Record<string, string>> = {
  // Identify a person on their own
  RRN: '주민번호',
  ALIEN_ID: '외국인번호',
  NATIONAL_ID: '신분번호',
  PASSPORT: '여권번호',
  DRIVER_LICENSE: '면허번호',
  IPIN: '아이핀',
  CARD_NUMBER: '카드번호',
  CARD_EXPIRY: '카드유효기간',
  CVC: 'CVC',
  ACCOUNT_NUMBER: '계좌번호',
  SECRET: '비밀정보',
  // Identify a person when combined with other data
  NAME: '이름',
  PHONE: '전화',
  EMAIL: '이메일',
  ADDRESS: '주소',
  ZIPCODE: '우편번호',
  BIRTHDATE: '생년월일',
  USER_ID: '아이디',
  GENERIC_ID: '식별번호',
  VEHICLE_NUMBER: '차량번호',
  IP_ADDRESS: 'IP',
  URL: '링크',
  DEPARTMENT: '부서',
  POSITION: '직책',
  ATTRIBUTE: '속성',
  MAJOR: '전공',
  // Not treated as personal data
  PLACE: '장소',
  ORGANIZATION: '기관',
  DATE: '날짜',
  TIME: '시간',
  QUANTITY: '수량',
  // Rules and user dictionary only
  BRN: '사업자번호',
  CUSTOM: '비공개',
};

export const TIERS = {
  tier1: ['RRN', 'ALIEN_ID', 'NATIONAL_ID', 'PASSPORT', 'DRIVER_LICENSE', 'IPIN', 'CARD_NUMBER', 'CARD_EXPIRY', 'CVC', 'ACCOUNT_NUMBER', 'SECRET'],
  tier2: [
    'NAME', 'PHONE', 'EMAIL', 'ADDRESS', 'ZIPCODE', 'BIRTHDATE', 'USER_ID', 'GENERIC_ID',
    'VEHICLE_NUMBER', 'IP_ADDRESS', 'URL', 'DEPARTMENT', 'POSITION', 'ATTRIBUTE', 'MAJOR',
  ],
  none: ['PLACE', 'ORGANIZATION', 'DATE', 'TIME', 'QUANTITY'],
} as const;

/**
 * The kinds as the options list groups them, by how much they say about a person.
 * CUSTOM has no box: the words always masked have their own field, and emptying it turns them off.
 */
export const TYPE_GROUPS: readonly (readonly [title: string, types: readonly string[]])[] = [
  ['그\u00a0자체로 사람을 특정하는 정보', TIERS.tier1],
  ['다른 정보와 합치면 사람을 특정하는 정보', [...TIERS.tier2, 'BRN']],
  ['보통은 개인정보로 보지 않는 정보', TIERS.none],
];

/** What a kind covers, for the names that do not say it on their own (from the model card's label table) */
export const TYPE_HINTS: Readonly<Record<string, string>> = {
  NATIONAL_ID: '다른 나라의 주민번호, 예: 미국 사회보장번호(SSN)',
  IPIN: '아이핀 번호와 연계정보',
  SECRET: '비밀번호, API 키, 토큰 같은 인증 정보',
  GENERIC_ID: '사번, 회원번호처럼 부여받은 번호',
  URL: '사람을 알아볼 수 있는 값이 든 링크',
  ADDRESS: '건물 번호나 호수까지 적힌 주소',
  ATTRIBUTE: '혈액형, 종교',
  PLACE: '건물 번호 없는 지명, 예: 강릉시',
  ORGANIZATION: '기관, 회사, 단체',
  QUANTITY: '비율, 개수 같은 수치',
};

/** Departments, positions and majors stay visible by default: masking them often makes the AI answer useless. */
export const DEFAULT_TYPES: ReadonlySet<string> = new Set([
  ...TIERS.tier1,
  ...TIERS.tier2.filter((t) => t !== 'DEPARTMENT' && t !== 'POSITION' && t !== 'MAJOR'),
  'BRN',
  'CUSTOM',
]);

export function label(type: string): string {
  return (Object.hasOwn(LABELS, type) && LABELS[type]) || '비공개';
}

/**
 * Name for placeholders written in English (#26): the type itself, [NAME1], [CARD_NUMBER1]. The words
 * always masked, and any type without a name, are PRIVATE, as they are 비공개 in Korean.
 */
export function englishLabel(type: string): string {
  return type !== 'CUSTOM' && Object.hasOwn(LABELS, type) ? type : 'PRIVATE';
}

/** Every name restore() reads for a type: Korean, then English */
export function labels(type: string): readonly string[] {
  const ko = label(type);
  const en = englishLabel(type);
  return ko === en ? [ko] : [ko, en];
}
