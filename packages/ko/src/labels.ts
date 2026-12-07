/**
 * Type names follow the labels of the NER model (atonlee/koelectra-ko-pii-ner).
 * BRN (business registration number) and CUSTOM (user dictionary) come only from rules and the user.
 * MAJOR is split off the model's ATTRIBUTE (refine.ts) so that it can stay visible by default.
 * Values are the Korean names used in placeholders, e.g. NAME → [이름1].
 */
export const LABELS: Readonly<Record<string, string>> = {
  // Identify a person on their own
  RRN: '주민번호',
  ALIEN_ID: '외국인번호',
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
  tier1: ['RRN', 'ALIEN_ID', 'PASSPORT', 'DRIVER_LICENSE', 'IPIN', 'CARD_NUMBER', 'CARD_EXPIRY', 'CVC', 'ACCOUNT_NUMBER', 'SECRET'],
  tier2: [
    'NAME', 'PHONE', 'EMAIL', 'ADDRESS', 'ZIPCODE', 'BIRTHDATE', 'USER_ID', 'GENERIC_ID',
    'VEHICLE_NUMBER', 'IP_ADDRESS', 'URL', 'DEPARTMENT', 'POSITION', 'ATTRIBUTE', 'MAJOR',
  ],
  none: ['PLACE', 'ORGANIZATION', 'DATE', 'TIME', 'QUANTITY'],
} as const;

/** Departments, positions and majors stay visible by default: masking them often makes the AI answer useless. */
export const DEFAULT_TYPES: ReadonlySet<string> = new Set([
  ...TIERS.tier1,
  ...TIERS.tier2.filter((t) => t !== 'DEPARTMENT' && t !== 'POSITION' && t !== 'MAJOR'),
  'BRN',
  'CUSTOM',
]);

export function label(type: string): string {
  return LABELS[type] ?? '비공개';
}
