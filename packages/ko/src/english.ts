/**
 * The kinds of personal data as an English screen names them. Placeholders written on such a screen use
 * englishLabel() (labels.ts): [NAME1], not the words here.
 */
import { LABELS, TYPE_GROUPS, TYPE_HINTS, label } from './labels';
import { PARTIAL_HINT, PARTIAL_LABELS } from './partial';

/** What the options say about the kinds */
export interface KindTexts {
  name(type: string): string;
  groups: readonly (readonly [title: string, types: readonly string[]])[];
  hints: Readonly<Record<string, string>>;
  partial: Readonly<Record<string, string>>;
  partialHint: string;
}

export const KOREAN_KINDS: KindTexts = { name: label, groups: TYPE_GROUPS, hints: TYPE_HINTS, partial: PARTIAL_LABELS, partialHint: PARTIAL_HINT };

const NAMES: Readonly<Record<string, string>> = {
  RRN: 'Resident registration number',
  ALIEN_ID: 'Foreigner registration number',
  PASSPORT: 'Passport number',
  DRIVER_LICENSE: 'Driver’s license number',
  IPIN: 'i-PIN',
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
  BRN: 'Business registration number',
  CUSTOM: 'Private',
};

const TITLES = [
  'Identifies a person on its own',
  'Identifies a person when combined with other data',
  'Not usually treated as personal data',
];

export const ENGLISH_KINDS: KindTexts = {
  name: (type) => (Object.hasOwn(LABELS, type) && NAMES[type]) || 'Private',
  groups: /* @__PURE__ */ TYPE_GROUPS.map(([, types], i) => [TITLES[i]!, types]),
  hints: {
    // Only Korea has these two. A Korean screen needs no words about them.
    RRN: 'Korea’s national ID number, much like a Social Security number in the US',
    ALIEN_ID: 'the ID number of foreigners who live in Korea',
    IPIN: 'Korean online ID numbers, and the code services use to recognize the same person (CI)',
    SECRET: 'passwords, API keys, tokens and other credentials',
    GENERIC_ID: 'numbers given to a person, such as an employee or member number',
    URL: 'links that hold a value that can identify a person',
    ADDRESS: 'addresses down to the building or unit number',
    ATTRIBUTE: 'blood type, religion',
    PLACE: 'place names without a building number, e.g. 강릉시 (the city of Gangneung)',
    ORGANIZATION: 'institutions, companies, groups',
    QUANTITY: 'figures such as ratios and counts',
  },
  partial: {
    ADDRESS: 'Keep addresses down to the city, county or district',
    BIRTHDATE: 'Keep the year of birth',
  },
  partialHint: 'The AI sees the part that is kept as it is. Examples: 서울\u00a0마포구\u00a0[ADDRESS1] (Mapo-gu, Seoul), 1990년\u00a0[BIRTHDATE1] (born in 1990)',
};
