import { DAY } from './rules';
import { validators } from './validators';

/**
 * What the names of columns and keys say about their values: date_of_birth, "passportNumber", Emergency contact.
 * 'OTHER' is a thing or a day that is nobody's, so that what the model finds under it can be left alone.
 */
const WHOSE = String.raw`(?:(?:contact|customer|client|patient|employee|staff|member|student|pupil|guest|tenant|landlord|passenger|driver|user|author|owner|holder|card ?holder|account ?holder|beneficiary|recipient|sender|applicant|candidate|parent|guardian|spouse|partner|child|teacher|manager|supervisor|agent|doctor|nurse|provider|physician|therapist|attorney|lawyer|witness|insured|claimant|participant|volunteer|player|donor|emergency contact|next of kin|primary contact|payee|payer|person|signatory|buyer|seller|lessee|lessor|resident|caregiver|interviewer|reviewer|approver|assignee|requester|reporter|attendee|subscriber|policy ?holder|trainee|traveller|traveler|visitor|registrant|cardholder|billing|shipping|home|work|personal|legal|preferred|primary|secondary|mother|father|husband|wife|son|daughter|s)(?:['’]?s)? )*`;
const kind = (words: string) => new RegExp(`^${WHOSE}(?:${words})$`);
const NUMBER = String.raw`(?: (?:number|numbers|no|num|nbr|nr|id|code|ref|reference|card))?`;

const KEYS: readonly (readonly [string, RegExp])[] = [
  ['EMAIL', kind('e ?mail(?: address| id)?')],
  ['IP_ADDRESS', kind('(?:ip|ipv4|ipv6|client ip|remote|remote addr|source ip|src ip|last ip|login ip)(?: address| addr)?')],
  ['BIRTHDATE', kind('dob|d o b|date of birth|birth ?date|birth ?day|b ?day|born|born on|date birth')],
  ['NAME', kind('(?:first|last|middle|full|given|family|maiden|birth|nick|sur|fore|legal|preferred)[ ]?names?|surname|forename|nickname|name (?:first|last|in full|on (?:the )?(?:card|account|portal|ticket|passport|booking|policy|licen[cs]e|bill|file|invoice|certificate|form|record|contract|lease|reservation|profile|statement|id))')],
  ['PHONE', kind(String.raw`(?:cell|mobile|office|day ?time|evening|contact|alternate|alt|emergency|tele)? ?(?:phone|tel|telephone|mobile|mob|cell|cellphone|fax|whatsapp|landline)(?: (?:number|no|num|nr))?(?: ?\d)?|contact (?:number|no|num)`)],
  ['ADDRESS', kind(String.raw`(?:mailing |street |postal |delivery |residential |current |permanent |previous |full |registered |correspondence |pick ?up |service |property )*(?:address|addr|street|residence)(?: line)?(?: ?\d)?`)],
  ['ZIPCODE', kind('zip|zip ?code|post ?code|postal(?: code)?|eircode')],
  ['NATIONAL_ID', kind(`(?:ssn|social security|social|sin|social insurance|nino|ni|national insurance|nhs|aadha?ar|pan|nric|fin|tfn|tax file|ppsn?|itin|tin|nin|bvn|national id|national identity|national identification|national identifier|id card|identity|cnic|my ?kad|cpf|curp|ird|philsys)${NUMBER}(?: number)?|(?:tax|tax ?payer)(?: identification)?(?: (?:id|number|no|reference|ref))+`)],
  ['PASSPORT', kind(`passport${NUMBER}`)],
  ['DRIVER_LICENSE', kind(`(?:driver'?s? ?|drivers' |driving )licen[cs]e${NUMBER}|dl(?: number| no)?|licen[cs]e(?: number| no)?`)],
  ['CARD_EXPIRY', kind('card exp(?:iry|iration|ires)?(?: date)?|exp(?:iry|iration)?(?: date)?|exp ?date|expires|valid (?:thru|until|to)')],
  ['CVC', kind('cvc2?|cvv2?|csc|cvn|card security code|check|check (?:code|value|digits)')],
  ['CARD_NUMBER', kind('(?:credit |debit |payment )?card(?: number| no| num)?|cc(?: number| num)?')],
  ['ACCOUNT_NUMBER', kind('(?:bank )?(?:account|acct|a c)(?: number| no| num)|bank account|iban|account iban')],
  ['SECRET', kind('(?:user |login |admin |wi ?fi |db |database )?(?:password|passwd|pwd|pw|pass|pass ?code|pass ?phrase|pin|pin code|otp)|(?:door|gate|access|alarm|entry|recovery|backup|lock ?box|key ?safe|building|safe)(?: code| pin)|(?:api|access|secret|private)(?: key| token)|(?:client|app) secret|token|secret')],
  ['USER_ID', kind('(?:db|database|mysql|postgres|smtp|ssh|s?ftp|imap|admin|remote) ?user(?: ?name)?|user ?name|user ?id|login(?: id| name)?|user login|handle|screen ?name|account name|nick|gamer ?tag|(?:slack|discord|telegram|skype|twitter|instagram|insta|github|gitlab|tik ?tok|snapchat|linkedin|twitch|reddit|steam|psn|venmo)(?: id| name| handle| user ?name)?')],
  ['GENERIC_ID', kind(`(?:employee|staff|emp|member|membership|student|pupil|patient|customer|cust|client|badge|policy|payroll|loyalty|case ?worker|subscriber|participant|donor|volunteer|tenant|resident|trainee|beneficiary|voter|insurance|health card|matric|enrolment|enrollment|learner|cardholder|frequent flyer|passenger|driver|rider|agent|medicare|medicaid|account customer)(?: id| number| no| num| nr| ref| reference| code| identifier| card| card number| record number)|badge|policy|mrn|medical record(?: number| no)?|chart(?: number| no)|npi`)],
  ['VEHICLE_NUMBER', kind('(?:licen[cs]e |number |vehicle |car |reg(?:istration)? )?plate(?: number| no)?|(?:vehicle |car |van )?(?:registration|reg|rego)(?: number| no| plate)?|vin(?: number| no)?|vehicle (?:number|no|identifier|identification number)|chassis(?: number| no)?')],
  ['ATTRIBUTE', kind('religion|religious (?:affiliation|belief)|faith|blood ?(?:type|group)')],
  // Days that are not a birth, things, and what describes them
  ['OTHER', /^(?:.* )?(?:date|day|time|timestamp|at|on|deadline|due|start|end|started|ended|hired|joined|created|updated|modified|issued|shipped|delivered|check ?(?:in|out)|arrival|departure|appointment|visit|period|month|year|age|qty|quantity|count|amount|total|subtotal|price|cost|fee|rate|unit|units|balance|salary|pay|hours|status|type|category|version|sku|size|colou?r|weight|height|dose|dosage|currency|language|priority|severity|level|score|grade|result|department|dept|division|team|role|title|position|job|occupation|profession|company|organi[sz]ation|employer|vendor|supplier|store|shop|brand|product|item|service|plan|city|town|state|province|country|region|county|nationality|location|site|room|floor|desk|seat|bay|gender|sex|race|ethnicity|event|action|method|path|url|endpoint|branch|commit|file|table|column|server|environment|env|region|zone|port|host|domain|subject|course|module|class|section|chapter|page|asset)$/],
  ['OTHER', /^(?:row|line|item|order|invoice|ticket|product|part|serial|tracking|claim|case|booking|quote|receipt|transaction|txn|payment|shipment|parcel|batch|lot|job|build|request|req|trace|session|event|asset|device|model|unit|copy|purchase order|po|confirmation|docket|contract|project|course|exam|flight|route|trip|meter|incident|issue|error|department|dept|store|shop|branch|company|vendor|supplier|sort|routing|swift|bic|bsb)(?: (?:id|number|no|num|nr|code|ref|reference|key|tag))?$|^(?:tag|index|idx|seq|uuid|guid|hash)$/],
];

/** Keys that hold a person's name in one place and a thing in another: a name, an owner, a contact */
const SOMEBODY = /^(?:name|names|first|last|(?:display|contact|customer|client|patient|employee|staff|member|student|guest|tenant|passenger|driver|user|author|owner|holder|account holder|card ?holder|beneficiary|recipient|sender|applicant|candidate|parent|guardian|teacher|manager|supervisor|agent|provider|participant|billing|shipping|payee) name|customer|client|patient|employee|guest|student|pupil|tenant|landlord|passenger|attendee|participant|volunteer|player|payee|payer|contact|contact person|primary contact|emergency contact|next of kin|card ?holder|account ?holder|holder|beneficiary|assignee|assigned to|author|reviewer|approver|(?:(?:last )?(?:created|updated|modified|edited|changed|opened|closed|resolved|reported|raised|logged|entered|submitted|approved|reviewed|checked|verified|prepared|written|posted|sent|received|requested|booked|assigned|recorded|completed|done|uploaded|added|deleted|removed|locked|merged|committed|authored|authori[sz]ed|seen|taken|held|issued|triaged|escalated|handled|served|printed|run|triggered|started|stopped) )?by|operator|maintainer|actor|owner|manager|supervisor|line manager|driver|teacher|instructor|doctor|physician|nurse|gp|dentist|signatory|signed by|signed|recipient|sender|applicant|candidate|referee|witness|claimant|insured|policy ?holder|parent|guardian|spouse|husband|wife|mother|father|child|dependent|lessee|lessor|buyer|seller|interviewer|interviewee|trainee|case ?worker|social worker|caregiver|carer|display|attn|attention|respondent|petitioner|plaintiff|defendant|lead|captain|coach|host|speaker|organi[sz]er|staff|person|resident|member|user|borrower|reader|visitor)(?: (?:name|label))?$/;

/** date_of_birth, dateOfBirth and "Date of birth *" are one key */
export const plainKey = (key: string) =>
  key.replace(/(\p{Ll}|\d)(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').replace(/[^\p{L}\p{N}'’]+/gu, ' ').trim().toLowerCase();

/** The kind of the values under a key, 'OTHER' for a thing, 'SOMEBODY' where the values must show it, null when it says nothing */
export function kindOfKey(key: string): string | null {
  const k = plainKey(key);
  if (SOMEBODY.test(k)) return 'SOMEBODY';
  return KEYS.find(([, re]) => re.test(k))?.[0] ?? null;
}

const COMPANY = /(?:^| )(?:ltd|limited|inc|llc|llp|corp|corporation|gmbh|plc|pty|co|company|group|services|solutions|systems|technologies|bank|university|college|school|hospital|clinic|agency|association|foundation|trust|council|department|dept|team|support|desk|office|billing|sales|accounts|payroll|hr|it|ops|admin|service|centre|center|store|shop|hotel|unknown|vacant|open|closed|pending|active|inactive|none|null|nil|tbd|tbc|n\/a|na|yes|no|true|false|self|various|multiple|anonymous|guest|customer|client|patient|user|test|example|street|road|avenue|st|rd|ave|new|old|the|and|for|of|to|in|on|with|main|default|primary|build|deploy|platform|engineering|marketing|finance|legal|operations|security|design|mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december)\.?(?= |$)/i;
const WORD = String.raw`\p{Lu}[\p{L}\p{M}]*(?:['’.-]\p{L}[\p{L}\p{M}]*)*\.?`;
const NAMES = new RegExp(String.raw`^(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Rev|Sir)\.? )?${WORD}(?:,? (?:(?:de|da|dos|del|della|di|la|le|van|von|der|den|ter|bin|binti|ibn|al|el|y|e)[ -])*${WORD}){0,4}$`, 'u');

/** Whether a value reads as the name of one person: words with capital letters, no digit, and no word of a company or a state */
export function readsAsName(value: string, least = 1): boolean {
  return value.length <= 60 && NAMES.test(value) && value.split(/[ ,]+/).length >= least && !COMPANY.test(value) && !EMPTY.test(value);
}

const EMPTY = /^(?:null|nil|none|n\/?a|nan|undefined|unknown|empty|blank|tbd|tbc|not (?:specified|provided|applicable|known|given|available|stated|recorded|disclosed|set|found|assigned|listed|yet known)|to be (?:confirmed|advised|decided|announced|determined)|(?:same )?as above|withheld|redacted|pending|anonymous|true|false|yes|no|string|varchar.*|text|int(?:eger)?|date|required|optional|-+|\.+|\\n|x+|\*+|\?+|\[.*\]|<.*>|\{.*\}|\$\{.*|%s|:\w+)$/i;
const DAYS = new RegExp(`^(?:${DAY}|\\d{8}|\\d{6}|(?:19|20)\\d\\d-\\d\\d-\\d\\dT.*)$`, 'i');
/** Six or eight digits may be a day as well as a number: under 'Employee ID' they are the number */
const PLAIN_DIGITS = /^(?:\d{6}|\d{8})$/;
const digits = (v: string) => v.replace(/\D/g, '').length;
/** A variable that holds a secret, in 'apiKey = newApiKey' */
const VARIABLE = /^[a-z]+(?:[A-Z][a-z]+)*(?:Key|Token|Secret|Password|Passwd|Pwd|Hash)$|^[a-z]+(?:_[a-z]+)*_(?:key|token|secret|password|passwd|pwd|hash)$/;

/** Whether a value has the form that its kind asks for. A column of ids may hold a word, and that of a phone nothing. */
export function fits(kind: string, value: string): boolean {
  if (EMPTY.test(value) || value.length > 120) return false;
  switch (kind) {
    case 'NAME':
      return NAMES.test(value) ? !COMPANY.test(value) : /^\p{L}[\p{L}'’ .-]{1,40}$/u.test(value) && value.split(' ').length <= 4 && !COMPANY.test(value);
    case 'EMAIL':
      return value.includes('@') && !/\s/.test(value);
    case 'IP_ADDRESS':
      return validators.ipv6!(value) || (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) && validators.ipv4!(value));
    case 'BIRTHDATE':
      return DAYS.test(value);
    case 'PHONE':
      return /^[\d\s+()./x-]+(?:ext\.? ?\d+)?$/i.test(value) && digits(value) >= 7 && digits(value) <= 18;
    case 'ADDRESS':
      return /\d/.test(value) && /\p{L}{2}/u.test(value) && /[\s,]/.test(value) && !/@|:\/\//.test(value);
    case 'ZIPCODE':
      return /^(?=.*\d)[A-Z\d][A-Z\d -]{2,9}$/i.test(value);
    case 'CARD_EXPIRY':
      return /^(?:0?[1-9]|1[0-2]) ?[/-] ?(?:20)?\d{2}$/.test(value);
    case 'CVC':
      return /^\d{3,4}$/.test(value);
    case 'CARD_NUMBER':
      return /^[\d -]+$/.test(value) && digits(value) >= 13 && digits(value) <= 19;
    case 'ACCOUNT_NUMBER':
      return /^[A-Z\d -]+$/.test(value) && digits(value) >= 6;
    case 'SECRET':
      return value.length >= 4 && !/\s/.test(value) && !VARIABLE.test(value) && validators.saidPassword!(value) && validators.notPlaceholder!(value) && !/[({]|^(?:self|this|req|args|config|settings|process|os|env|secrets)\./.test(value);
    case 'USER_ID':
      return /^@?[\p{L}\p{N}][\p{L}\p{N}_.-]{1,31}$/u.test(value) && validators.person!(value);
    case 'ATTRIBUTE':
      return /^\p{L}[\p{L}\p{N} +()−-]{0,30}$/u.test(value);
    case 'VEHICLE_NUMBER':
      return /^(?=.*\d)[A-Z\d][A-Z\d -]{3,17}$/i.test(value);
    default:
      // Numbers: a national id, a passport, a licence, a number of an organisation
      return /^[A-Z\d][A-Z\d ./-]{2,24}$/i.test(value) && digits(value) >= (kind === 'GENERIC_ID' ? 2 : 4) && (PLAIN_DIGITS.test(value) || !DAYS.test(value));
  }
}
