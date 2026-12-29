import type { Validator } from '@hahoe/core';
import { validators as korean } from '@hahoe/ko';
import { withoutEnd } from './trim';

const digitsOf = (s: string) => s.replace(/\D/g, '');
const joined = (s: string) => s.replace(/[\s.-]/g, '').toUpperCase();
const count = (from: number, to: number): Validator => (value) => {
  const n = digitsOf(value).length;
  return n >= from && n <= to;
};

/** Lengths of the IBANs of each country. Countries that are not here are checked by the check digits alone. */
export const IBAN_LENGTHS: Readonly<Record<string, number>> = {
  AD: 24, AE: 23, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18, FR: 27, GB: 22, GR: 27,
  HR: 21, HU: 28, IE: 22, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20, LV: 21, MT: 31, NL: 18, NO: 15, PK: 24, PL: 28, PT: 25, RO: 24,
  SA: 24, SE: 24, SI: 19, SK: 24, TR: 26, UA: 29,
};

/** Check digits of an IBAN (ISO 13616): with the first four characters at the end and A as 10, the rest by 97 is 1 */
export const iban: Validator = (value) => {
  const v = joined(value);
  const length = IBAN_LENGTHS[v.slice(0, 2)];
  if (length ? v.length !== length : v.length < 15 || v.length > 34) return false;
  let rest = 0;
  for (const c of v.slice(4) + v.slice(0, 4)) {
    const n = Number.parseInt(c, 36);
    rest = (rest * (n > 9 ? 100 : 10) + n) % 97;
  }
  return rest === 1;
};

/** The Luhn check at any length: Canadian social insurance numbers (9 digits), South African ids (13) */
export const luhnDigits: Validator = (value) => {
  const d = digitsOf(value);
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const n = Number(d[d.length - 1 - i]) * (i % 2 === 1 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  return d.length > 1 && sum % 10 === 0;
};

/** South African id: YYMMDD of a real day, then a Luhn number */
export const southAfricanId: Validator = (value) => {
  const d = digitsOf(value);
  const [month, day] = [Number(d.slice(2, 4)), Number(d.slice(4, 6))];
  return d.length === 13 && month >= 1 && month <= 12 && day >= 1 && day <= 31 && luhnDigits(d);
};

/** Check digit of a UK NHS number: weights 10 to 2, by 11 */
export const nhs: Validator = (value) => {
  const d = digitsOf(value);
  if (d.length !== 10) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * (10 - i);
  return (11 - (sum % 11)) % 11 === Number(d[9]);
};

const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/** Verhoeff check of an Indian Aadhaar number. The first digit is 2 to 9. */
export const aadhaar: Validator = (value) => {
  const d = digitsOf(value);
  if (d.length !== 12 || d[0]! < '2') return false;
  let c = 0;
  for (let i = 0; i < 12; i++) c = D[c]![P[i % 8]![Number(d[11 - i])]!]!;
  return c === 0;
};

/** Check letter of a Singapore NRIC or FIN. Numbers from M are checked by their form only. */
export const nric: Validator = (value) => {
  const v = value.toUpperCase();
  if (!/^[STFGM]\d{7}[A-Z]$/.test(v)) return false;
  if (v[0] === 'M') return true;
  const sum = [2, 7, 6, 5, 4, 3, 2].reduce((n, w, i) => n + w * Number(v[i + 1]), v[0] === 'T' || v[0] === 'G' ? 4 : 0);
  return (v[0] === 'S' || v[0] === 'T' ? 'JZIHGFEDCBA' : 'XWUTRQPNMLK')[sum % 11] === v[8];
};

const VIN = Object.fromEntries([...'ABCDEFGH'].map((c, i) => [c, i + 1]).concat([...'JKLMN'].map((c, i) => [c, i + 1]), [['P', 7], ['R', 9]], [...'STUVWXYZ'].map((c, i) => [c, i + 2])));

/** Check digit of a vehicle identification number, the ninth character. North American cars have it, others often not. */
export const vin: Validator = (value) => {
  const v = value.toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v) || !/\d/.test(v) || !/[A-Z]/.test(v)) return false;
  const sum = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2].reduce((n, w, i) => n + w * Number(VIN[v[i]!] ?? v[i]), 0);
  return v[8] === (sum % 11 === 10 ? 'X' : String(sum % 11));
};

/** An IPv6 address: up to eight groups, fewer only around one '::' */
export const ipv6: Validator = (value) => {
  const halves = value.split('::');
  const groups = value.split(':').filter(Boolean);
  if (halves.length > 2 || !groups.every((g) => /^[\da-f]{1,4}$/i.test(g))) return false;
  // '::1' is this computer, and 'a::b' is code
  return /\d/.test(value) && (halves.length === 2 ? groups.length >= 2 && groups.length <= 7 && value.length >= 7 : groups.length === 8);
};

/** Digits of a phone number, with the country code and an extension */
export const phoneDigits = count(7, 21);

/** Words that stand where a password would: a type, an empty value, or what is said about a password */
const NOT_SECRET = new Set(
  `string str text number int integer bool boolean null none nil undefined true false required optional varchar char hash hashed encrypted
  protected reset resets expired expires incorrect invalid wrong right correct missing empty blank unknown same different new old weak strong
  short long secure safe forgotten changed updated stored saved sent shown hidden needed set not never always also still only just very too so
  now then there here that this these those the a an my your his her our their its it in on at to of for from with by as and or but if when
  where what which who how because after before working broken field fields input inputs manager managers policy policies prompt screen page
  change changes recovery please ask tbd na n/a yes no ok done below above attached separately written printed protected again immediately management notification notifications generator strength requirements`.split(/\s+/),
);

/** A password as people write one: it has a digit or a symbol in it, or is no word that is said about passwords */
export const saidPassword: Validator = (value) => {
  const cut = withoutEnd(value, /[.,;:!?)]/);
  const v = cut === value && value.endsWith('**') ? value.slice(0, -2) : cut;
  return v.length >= 3 && /[\p{L}\p{N}]|[^-=+_*#|~]/u.test(v) && !NOT_SECRET.has(v.toLowerCase()) && !/^(?:x{3,}|\*+|•+|\.+|<.*>|\{.*\}|\$\{?.*|process\.env.*|os\.environ.*|your.*)$/i.test(v);
};

/** Four digits that are a year tell a date, not a number of somebody */
export const notYear: Validator = (value) => !/^(?:19|20)\d\d$/.test(value);

export const fourDigits: Validator = (value) => digitsOf(value).length >= 4 && joined(value).length >= 5;

/** A number an organisation gives somebody: three digits or more, and neither a year nor a day */
export const idLike: Validator = (value) => digitsOf(value).length >= 3 && notYear(value) && !/^(?:19|20)\d\d[-/.]\d{1,2}(?:[-/.]\d{1,2})?$/.test(value);

/** Accounts that are nobody's, and words that follow a label without being its value */
const NOBODY = new Set(
  `root admin administrator user users username name yourname your-name your_name your_username me you guest public shared default ubuntu debian
  centos fedora ec2-user ec2 azureuser opc vagrant docker runner runneradmin node npm app apps www www-data nginx apache http https httpd
  postgres postgresql mysql mariadb redis mongo mongodb rabbitmq kafka jenkins gitlab git github circleci travis buildkite buildbot ci ci-bot
  deploy deployer deployment bot service svc system daemon nobody operator support info help sales contact team staff test tester testuser
  test-user test_user demo example sample dev develop prod production staging localhost local host server client web api backend frontend
  database db data backup log logs tmp temp home pi kali oracle sa sysadmin hadoop spark airflow grafana prometheus elastic elasticsearch
  kibana consul vault terraform ansible k8s kubernetes kube minikube vscode codespace coder jovyan jupyter conda kiosk noreply no-reply
  page screen form button flow is was the a an and or not failed failure successful required field fields table column id ids names error
  errors attempt attempts details credentials information link url here there please again now with to for in on at of from but if when then
  that this it its my your his her our their has have had does did can could will would should must may might be been being are were do
  everyone channel all media import charset font-face keyframes supports param params return returns throws override deprecated see since
  author version component injectable input output autowired test before after dataclass property staticmethod classmethod pytest gmail
  hotmail yahoo outlook icloud null none undefined string str number int true false password email phone account accounts settings string
  store shop office desk reception front mon tue wed thu fri sat sun monday tuesday wednesday thursday friday saturday sunday today
  yesterday tomorrow name's functionality linked keep mine yours theirs hers ours entity both either neither await request.form e.g i.e tbc tbd unknown`.split(/\s+/),
);
export const person: Validator = (value) => {
  const v = value.replace(/^@/, '').toLowerCase();
  return v.length >= 2 && /\p{L}/u.test(v) && !NOBODY.has(v) && !/\.(?:com|org|net|io|py|js|ts|tsx|jsx|json|ya?ml|toml|txt|md|csv|log|sh|go|rs|java|rb|php|cs|html?|css|sql|xml|pdf|docx?|xlsx?|png|jpe?g)$/.test(v) && !/^(?:v?\d+(?:\.\d+)*|[\d.]+(?:px|em|rem|ms|s|kb|mb|gb)?)$/.test(v);
};

export const validators: Readonly<Record<string, Validator>> = {
  ...korean, iban, southAfricanId, nhs, aadhaar, nric, vin, ipv6, phoneDigits, saidPassword, notYear, fourDigits, idLike, person,
};
