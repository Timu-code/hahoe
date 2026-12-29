/**
 * The kinds of personal data as an English screen names them. Placeholders written on such a screen use
 * englishLabel() (labels.ts): [NAME1], not the words here.
 */
import { LABELS, TYPE_GROUPS, TYPE_HINTS, label } from './labels';
import { PARTIAL_HINTS, PARTIAL_LABELS } from './partial';

/** What the options say about the kinds */
export interface KindTexts {
  name(type: string): string;
  groups: readonly (readonly [title: string, types: readonly string[]])[];
  hints: Readonly<Record<string, string>>;
  partial: Readonly<Record<string, string>>;
  partialHints: Readonly<Record<string, string>>;
}

export const KOREAN_KINDS: KindTexts = { name: label, groups: TYPE_GROUPS, hints: TYPE_HINTS, partial: PARTIAL_LABELS, partialHints: PARTIAL_HINTS };

const NAMES: Readonly<Record<string, string>> = {
  RRN: 'Resident registration number (Korea)',
  ALIEN_ID: 'Foreigner registration number (Korea)',
  NATIONAL_ID: 'National ID number',
  PASSPORT: 'Passport number',
  DRIVER_LICENSE: 'Driver’s license number',
  IPIN: 'Online ID number (Korea)',
  CARD_NUMBER: 'Card number',
  CARD_EXPIRY: 'Card expiry date',
  CVC: 'CVC',
  ACCOUNT_NUMBER: 'Bank account number',
  SECRET: 'Secret',
  NAME: 'Name',
  PHONE: 'Phone',
  EMAIL: 'Email',
  ADDRESS: 'Address',
  ZIPCODE: 'Postal code',
  BIRTHDATE: 'Date of birth',
  USER_ID: 'User ID',
  GENERIC_ID: 'ID number',
  VEHICLE_NUMBER: 'License plate number',
  IP_ADDRESS: 'IP',
  URL: 'Link',
  DEPARTMENT: 'Department',
  POSITION: 'Position',
  ATTRIBUTE: 'Attribute',
  MAJOR: 'Major',
  PLACE: 'Place',
  ORGANIZATION: 'Organization',
  DATE: 'Date',
  TIME: 'Time',
  QUANTITY: 'Quantity',
  BRN: 'Business registration number (Korea)',
  CUSTOM: 'Private',
};

/** What only Korea has comes last on an English screen */
const KOREAN_ONLY = ['RRN', 'ALIEN_ID', 'IPIN', 'BRN'];
const koreanLast = (types: readonly string[]) => [...types.filter((t) => !KOREAN_ONLY.includes(t)), ...types.filter((t) => KOREAN_ONLY.includes(t))];

const TITLES = [
  'Identifies a person on its own',
  'Identifies a person when combined with other data',
  'Not usually treated as personal data',
];

export const ENGLISH_KINDS: KindTexts = {
  name: (type) => (Object.hasOwn(LABELS, type) && NAMES[type]) || 'Private',
  groups: /* @__PURE__ */ TYPE_GROUPS.map(([, types], i) => [TITLES[i]!, koreanLast(types)]),
  hints: {
    // A Korean screen needs no words about these two
    RRN: 'Korea’s national ID number, much like a Social Security number in the US',
    ALIEN_ID: 'the ID number of foreigners who live in Korea',
    NATIONAL_ID: 'such as a US Social Security number, a UK National Insurance number or an Indian Aadhaar number',
    IPIN: 'i-PIN, which stands in for the resident registration number online, and CI, the code that tells services two accounts are the same person’s',
    SECRET: 'passwords, API keys, tokens and other credentials',
    GENERIC_ID: 'numbers given to a person, such as an employee or member number',
    URL: 'links that hold a value that can identify a person',
    ADDRESS: 'addresses down to the building or unit number',
    ATTRIBUTE: 'blood type, religion',
    PLACE: 'place names without a street number, e.g. Denver',
    ORGANIZATION: 'institutions, companies, groups',
    QUANTITY: 'figures such as ratios and counts',
  },
  partial: {
    ADDRESS: 'Keep the city and state of an address',
    BIRTHDATE: 'Keep the year of birth',
  },
  partialHints: {
    ADDRESS: 'The AI still sees the city and state. Example: [ADDRESS1],\u00a0Springfield,\u00a0IL',
    BIRTHDATE: 'The AI still sees the year. Example: [BIRTHDATE1],\u00a01990',
  },
};
