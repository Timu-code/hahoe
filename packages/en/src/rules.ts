import type { RuleSpec } from '@hahoe/core';
import { rules as korean } from '@hahoe/ko';

const x = String.raw;

/** Rules that hold in every language, taken from the Korean pack by their ids */
const SHARED = ['email', 'card', 'card-amex', 'card-plain', 'ipv4', 'api-key', 'jwt', 'private-key', 'url-password', 'labeled-token', 'auth-header'];

/** A pattern in small letters, so that it reads a label in any case while the value beside it keeps its own */
const anyCase = (pattern: string) =>
  pattern.replace(/\\p\{\w+\}|\\.|\[[^\]]*\]|[a-z]/g, (m) =>
    m[0] === '\\' || m.startsWith('[^') ? m : m[0] === '[' ? `[${m.replace(/\\.|[^a-z]/g, '').toUpperCase()}${m.slice(1)}` : `[${m}${m.toUpperCase()}]`,
  );

/**
 * What may stand between a label and its value: 'number', 'is', a colon, a quote ('SSN is', 'Passport No.:', 'my badge
 * number. It's'). Any other word ends the reach of the label. The value may stand on the next line, but not when the
 * label ends the heads of a table: under 'staff no,name,door pin' the next line starts with a staff number.
 */
const NEXT_LINE = x`\n(?<!(?:\S\t|[;|]|,\S|[^\s.!?:] {2,}\S)[^\n]{0,120}\n)`;
const GAP = anyCase(x`(?:[ \t]{0,3}(?:(?:is|was|are|be|now|still|currently|reads|says|to|as|numbers?|num|nbr|no|nr|id|ref|reference|code|on file|(?:you|we|i|they) (?:sent|gave|got|set|chose)(?: me| us| you)?|(?:he|she) gave (?:me|us)|(?:(?:has|have|had|is|was|got) )?(?:been )?(?:gone back|went back|goes back|changed|reset|switched) to)(?![\p{L}\p{N}_-])\.?|[.,] ?(?:it|mine|that|this|hers|his)(?:['’]s| is| was)|[:=#|*"'“”‘’\x60\[]|\((?!\d{2,5}\))|[=-]>|[-–—](?![\d]))){0,6}`) + x`(?:[^\S\n]|${NEXT_LINE}){0,3}`;
/** A label starts and ends as a word of its own: not 'password-reset' */
const label = (words: string, value: string, gap = GAP) => x`(?<![\p{L}\p{N}_-])(?:${anyCase(words)})(?![\p{L}\p{N}]|-\p{L})${gap}(${value})(?![\p{L}\p{N}]|[-–]\d)`;
const said = (id: string, type: string, words: string, value: string, more: Partial<RuleSpec> = {}): RuleSpec => ({
  id, type, pattern: label(words, value), group: 1, score: 0.9, ...more,
});

/** Words of a hint, a label or an error that stands where a password would: "password": "must be 8 characters" */
const NO_PASSWORD = 'must|least|most|characters?|digits?|letters?|minimum|maximum|enter|your|required|between|days?|hours?|minutes?|pass ?words?|pass ?phrases?|is|are|was|not|no|the|this|too|invalid|incorrect|wrong|forgot(?:ten)?|missing|empty|changed|reset|expired?|should|cannot|please|new|old|same|as|see|ask';

const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const YEAR = x`(?:(?:18|19|20)\d{2}|['’]?\d{2})`;
/** Between the parts of a day. A narrow page breaks it over two lines. */
const PART = x`(?: |-|[ ]?\r?\n)`;
/** A day, as English writes it: 04/17/1958, 17.4.58, 1958-04-17, April 17th, 1958, 17 Apr 1958, 3rd of March */
export const DAY = x`(?:(?:18|19|20)\d{2}([-/.])\d{1,2}\1\d{1,2}|\d{1,2}([-/.])\d{1,2}\2(?:(?:18|19|20)\d{2}|\d{2})|(?:${MONTH})\.?${PART}\d{1,2}(?:st|nd|rd|th)?(?:,?${PART}${YEAR})?|\d{1,2}(?:st|nd|rd|th)?${PART}(?:of )?(?:${MONTH})\.?(?:,?${PART}${YEAR})?)`;
/** The same without groups to count, for rules with a group of their own */
const DAY_FLAT = DAY.replace(x`([-/.])\d{1,2}\1`, x`[-/.]\d{1,2}[-/.]`).replace(x`([-/.])\d{1,2}\2`, x`[-/.]\d{1,2}[-/.]`);

const STREET = 'street|str?|avenue|ave?|road|rd|boulevard|blvd|drive|dr|lane|ln|court|ct|place|pl|way|terrace|terr?|tce|circle|cir|parkway|pkwy|highway|hwy|square|sq|trail|trl|close|crescent|cres|gardens?|gdns|grove|mews|row|walk|rise|quay|hill|view|vale|wharf|esplanade|parade|pde|alley|loop|turnpike|pike|plaza|crossing|point|ridge|bend|cove|glen|heights|broadway|marg|chowk|nagar|salai|enclave|estate|green|park';
const UNIT = anyCase(x`(?:flat|unit|apt|apartment|suite|ste|room|rm|shop|level|lvl|floor|fl|block|blk|villa|lot|studio|basement|bsmt|house|building|bldg)\.?`);
const STATE = x`(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]|AB|BC|MB|NB|N[LST]|ON|PE|QC|SK|YT|NSW|VIC|QLD|TAS|ACT)`;
const UK_CODE = x`(?:GIR ?0AA|[A-PR-UWYZ][A-HK-Y]?\d[\dA-HJKMNPR-Y]? ?\d[ABD-HJLNP-UW-Z]{2})`;
const CA_CODE = x`[ABCEGHJ-NPRSTVXY]\d[A-Z][ -]?\d[A-Z]\d`;
const IE_CODE = x`(?:[AC-FHKNPRTV-Y]\d\d|D6W) ?[\dAC-FHKNPRTV-Y]{4}`;
const ZIP = x`(?:\d{5}(?:-\d{4})?|${UK_CODE}|${CA_CODE}|${IE_CODE}|\d{4}|\d{6}|\d{3} \d{3})`;
/** A town or a county: words with capital letters */
const TOWN = x`(?:(?:St|Ste|Mt|Ft|Pt)\. ?)?\p{Lu}[\p{L}'’-]+(?: (?:(?:St|Ste|Mt|Ft|Pt)\. ?)?\p{Lu}[\p{L}'’-]+| (?:upon|on|under|by|of|the|de|la|le|el|del|in)(?=[ -]\p{Lu})){0,3}`;
const JOIN = x`(?:,?[ \t]+|,|[ \t]*,?[ \t]*\r?\n[ \t]*)`;
/** What follows a street: the flat, the town, the state and the postal code. It ends in a state or a postal code. */
const TAIL = x`(?:${JOIN}(?:${TOWN}${JOIN}){0,2}(?:${STATE}(?:${JOIN}${ZIP})?|${ZIP})(?:, ${TOWN})?)`;
/** A town and a county on the same line without a code, before a mark or the end of the line. Not the greeting after an address. */
const TOWNS = x`(?:, (?!(?:Apt|Apartment|Unit|Flat|Suite|Ste|Room|Rm|Floor|Level|Building|Bldg|House|H|No|Plot|Thanks|Thank|Please|Regards|Cheers|Best|Kind|Hi|Hello|Dear|And|But|Or|The|Ring|Call|Text|Phone|Tel|Mobile|Email|Attn|If|We|You|I|My|Our|He|She|They|It|This|That|There|Mr|Mrs|Ms|Dr)\b)${TOWN}(?: \d{1,2})?){1,3}(?:, [A-Z]{1,2}\d{1,2}[A-Z]?)?(?=[.,;:)"'”*]|\s*(?:\n|$)| (?:and|or|in|on|at|is|was|to|with|for|by|from|where|which|who|has|before|after|since)\b)`;
const FLAT = x`(?:${JOIN}(?:${UNIT} ?#? ?(?=[\w-]{0,5}\d|[A-Za-z]\b)[\w-]{1,6}|#[ ]?(?=[\w-]{0,7}\d|[A-Za-z]\b)[\w-]{1,8}|\d{1,2}(?:st|nd|rd|th) [Ff]loor))`;

const INDIAN_STATE = '(?:A[NPRS]|BR|CG|CH|D[DLN]|G[AJ]|H[PR]|J[HK]|K[AL]|L[AD]|M[HLNPZ]|NL|O[DR]|P[BY]|RJ|SK|T[GNRS]|U[AKP]|WB)';
const RELIGION = x`(?:muslim|christian|catholic|roman catholic|jewish|hindu|sikh|buddhist|mormon|protestant|(?:greek |russian |eastern )?orthodox(?: jewish| christian)?|baptist|methodist|anglican|presbyterian|lutheran|pentecostal|quaker|adventist|jehovah['’]s witness|atheist|agnostic|jain|zoroastrian|bah[aá]['’]?[ií]|rastafarian|jew|islam|christianity|judaism|hinduism|sikhism|buddhism|catholicism)`;

/** Words that say what a code opens, so that it is a secret and no product code or postal code */
const OPENS = 'door|gate|alarm|entry|access|garage|building|lobby|front|side|back|gym|bathroom|toilet|restroom|safe|locker|lock ?box|key ?box|key ?safe|keypad|key ?pad|buzzer|intercom|unlock|unlocking|temporary|temp|recovery|backup|back-up|verification|one[- ]time|log-?in|sign-?in|sms|2fa|mfa|otp|pairing|parental|voice ?mail|sim|screen|security|cabinet|padlock|storage|shed|house|flat|office|room|wi-?fi|router|vault';
const ID_OWNERS = 'employee|staff|emp|badge|member(?:ship)?|student|pupil|patient|customer|client|cust|policy(?:holder)?|payroll|pay(?:roll)? ref|medical record|mrn|m\\.r\\.n|chart|hospital|loyalty|frequent flyer|frequent flier|rewards|subscriber|beneficiary|voter|library card|case ?worker|enrol?lment|applicant|candidate|npi|dea|resident|tenant|volunteer|donor|participant|trainee|service|driver|agent|clerk|officer|user|group|insurance|insured|matric(?:ulation)?|roll|exam|learner|pass ?holder|cardholder|kaiser|medicare|medicaid|health card|insurance card';

const HOST = x`(?:https?:\/\/)?(?:[\w-]+\.)+[A-Za-z]{2,}(?::\d{2,5})?`;
/** The part of a link that names a person: with a letter, and none of the words that lead to a page of the site */
const WHO = x`(?!(?:new|edit|log-?in|log-?out|sign-?in|sign-?up|sign-?out|register|me|self|settings|search|all|list|index|pages?|about|help|faq|terms|privacy|null|undefined|id|names?|username|users?|admin|default|export|import|count|invite|roles?|groups?|teams?|directory|profile|home|explore|features|pricing|blog|docs|api|orgs|topics|status|share|sharer|watch|hashtag|intent|jobs|company|school|feed|groups|events|marketplace|reel|reels|stories|p|r|channel|playlist|results|embed|v\d+)(?:[/?#\s.,;:)"'\]]|$))(?=[\p{N}._%-]*\p{L})[\p{L}\p{N}][\p{L}\p{N}_%-]*(?:\.[\p{L}\p{N}_%-]+)*`;
const PROFILE = x`(?<![\p{L}\p{N}@/._-])(?:${HOST}(?:\/[\w.-]+)*?\/(?:(?:people|person|u|users?|in|staff|sellers?|memorials?|profiles?|authors?|members?)\/${WHO}|[@~]${WHO})|(?:https?:\/\/)?profiles?\.(?:[\w-]+\.)+[a-z]{2,}\/${WHO}|(?:https?:\/\/)?(?:www\.|m\.|mobile\.)?(?:github\.com|gitlab\.com|x\.com|twitter\.com|instagram\.com|facebook\.com|fb\.com|t\.me|venmo\.com|paypal\.me|linktr\.ee|soundcloud\.com|twitch\.tv|behance\.net|dribbble\.com|cash\.app\/\$)\/?(?![\p{L}\p{N}_.%-]*\/\w)${WHO}|(?:https?:\/\/)?(?:www\.)?(?:calendly|cal|meetup)\.com\/${WHO}(?:\/[\w-]+)?)(?![\p{L}\p{N}])\/?`;

/** What stands under the page of a person, or a sum of money for them. A name after github.com with more behind it is mostly that of a project. */
const PROFILE_PAGE = x`(?<![\p{L}\p{N}@/._-])(?:https?:\/\/)?(?:www\.|m\.|mobile\.)?(?:x\.com|twitter\.com|instagram\.com|facebook\.com|fb\.com|soundcloud\.com|twitch\.tv|behance\.net|dribbble\.com|paypal\.me|cash\.app)\/(?!i\/)\$?${WHO}\/(?:status|with_replies|media|likes|followers|following|about|photos?|posts?|videos?|friends|reels?|p|tagged|clips?|schedule|tracks|sets|projects|\d+(?:\.\d\d)?(?:[A-Za-z]{3})?)(?![\w-])\/?(?:[\w/.?=&%#+~-]*[\w/])?`;

/** Not the rest of a longer number. A short one at the start of the line counts the rows: 2 0044 7700 900142 */
const NO_DIGITS_BEFORE = x`(?<![\w+.-]|(?<!^\d{0,2})\d )`;

/**
 * Patterns with fixed forms or a label. What they find is sure enough to stand above the model.
 * Labels are read in any case; values keep the case their form asks for in the validators.
 */
export const rules: readonly RuleSpec[] = [
  ...korean.filter((r) => SHARED.includes(r.id)),
  { id: 'email-apostrophe', type: 'EMAIL', note: "liam.o'connor@example.ie", pattern: x`(?<![\w.%+'’-])[A-Za-z][\w.%+-]*['’][A-Za-z][\w.%+-]*@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}`, score: 0.99 },

  // Numbers a state gives a person
  { id: 'ssn', type: 'NATIONAL_ID', note: 'US social security number, 3-2-4', pattern: x`(?<![\w-])(?!000|666)[0-8]\d{2}[-–](?!00)\d{2}[-–](?!0000)\d{4}(?![\w-])`, score: 0.95 },
  { id: 'itin', type: 'NATIONAL_ID', note: 'US taxpayer number for people without a social security number', pattern: x`(?<![\w-])9\d{2}[-–][5-9]\d[-–]\d{4}(?![\w-])`, score: 0.95 },
  { id: 'national-insurance', type: 'NATIONAL_ID', note: 'UK National Insurance number: QQ 12 34 56 C', pattern: x`(?<![A-Za-z0-9])[A-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-D](?![A-Za-z0-9])`, score: 0.92 },
  { id: 'pan', type: 'NATIONAL_ID', note: 'Indian permanent account number: ABCPE1234F, where the fourth letter tells the kind of holder', pattern: x`(?<![A-Za-z0-9])[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z](?![A-Za-z0-9])`, score: 0.92 },
  { id: 'cnic', type: 'NATIONAL_ID', note: 'Pakistani identity card, 5-7-1', pattern: x`(?<![\w-])\d{5}-\d{7}-\d(?![\w-])`, score: 0.95 },
  { id: 'mykad', type: 'NATIONAL_ID', note: 'Malaysian identity card: a birth date, then 2-4', pattern: x`(?<![\w-])\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-\d{2}-\d{4}(?![\w-])`, score: 0.92 },
  { id: 'hkid', type: 'NATIONAL_ID', note: 'Hong Kong identity card: A123456(7)', pattern: x`(?<![A-Za-z0-9])[A-Z]{1,2}\d{6}\([\dA]\)`, score: 0.95 },
  { id: 'nric', type: 'NATIONAL_ID', note: 'Singapore NRIC and FIN, by the check letter', pattern: x`(?<![A-Za-z0-9])[STFGM]\d{7}[A-Z](?![A-Za-z0-9])`, validate: 'nric', score: 0.95 },
  { id: 'aadhaar', type: 'NATIONAL_ID', note: 'Indian Aadhaar number, 4-4-4, by the check digit', pattern: x`(?<!\d[ -]?)[2-9]\d{3}[ -]\d{4}[ -]\d{4}(?![ -]?\d)`, validate: 'aadhaar', score: 0.9 },
  { id: 'south-african-id', type: 'NATIONAL_ID', note: 'South African id: a birth date and a Luhn number', pattern: x`(?<![\d-])\d{6} ?\d{4} ?\d{3}(?![\d-])`, validate: 'southAfricanId', score: 0.9 },
  { id: 'medicare', type: 'NATIONAL_ID', note: 'Australian Medicare card, 4-5-1 and the place on the card', pattern: x`(?<=(?<!\p{L})medicare(?: (?:card|number|no\.?|is))*[ :#]{1,3})\d{4} ?\d{5} ?\d(?: ?[/-] ?\d)?(?![\w-])`, flags: 'i', score: 0.9 },
  said('said-national-id', 'NATIONAL_ID', x`ssn|s\.s\.n\.?|social(?: security)?(?: number| no\.?| #)?|itin|sin|social insurance(?: number)?|national insurance(?: number| no\.?)?|ni(?: number| no\.?)|nino|nhs(?: number| no\.?)?|aadha?ar(?: number| card| no\.?)?|pan(?: card| number| no\.?)|nric|fin|tfn|tax file(?: number| no\.?)?|pps(?:n| number| no\.?)?|tax(?:payer)? id(?:entification)?(?: number| no\.?)?|nin|bvn|bank verification(?: number)?|national (?:id|identity|identification)(?: card)?(?: number| no\.?)?|identity (?:card|number)(?: number| no\.?)?|id (?:card )?(?:number|no\.?)|cnic|mykad|ird(?: number| no\.?)?|philsys(?: number| id)?|umid|curp|cpf`, x`[A-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-Z]|(?:[A-Z]{1,4}[ -]?)?\d(?:[ .-]?\d){4,15}(?:-?[A-Z]{1,2})?`),

  { id: 'uk-driving-licence', type: 'DRIVER_LICENSE', note: 'UK driving licence, 16 characters: MORGA657054SM9IJ', pattern: x`(?<![A-Za-z0-9])[A-Z9]{5} ?\d{6} ?[A-Z9]{2}\d[A-Z]{2}(?![A-Za-z0-9])`, score: 0.95 },
  { id: 'indian-driving-licence', type: 'DRIVER_LICENSE', note: 'Indian driving licence: state, office, year of issue, seven digits', pattern: x`(?<![A-Za-z0-9-])${INDIAN_STATE}[ -]?\d{2}[ -]?(?:19|20)\d{2}[ -]?\d{7}(?![\w-])`, score: 0.92 },
  said('said-driver-license', 'DRIVER_LICENSE', x`(?:driver(?:['’]?s)?|drivers['’]|driving|motorist)[ -]?(?:licen[cs]e|lic\.?|permit)|dl(?: ?#| no\.?| number)|d\.l\.|licen[cs]e(?: number| no\.?| #)(?= ?[:#]? ?[A-Z]?\d[\d-]{4,})`, x`(?:[A-Z]{1,3}[ -]?)?[A-Za-z0-9]*\d[A-Z0-9]*(?:[ -](?=[A-Z]{0,3}\d)[A-Z0-9]+){0,4}`, { validate: 'fourDigits' }),
  said('said-passport', 'PASSPORT', x`passports?(?: (?:number|no\.?|num|book|card|id))?`, x`(?=(?:[A-Za-z]*\d){5})[A-Za-z0-9]{6,12}`),

  // Cards and accounts
  { id: 'card-expiry', type: 'CARD_EXPIRY', note: 'MM/YY after a word such as exp, near a card', pattern: label(x`exp(?:iry|ires?|iration|iring)?(?: date)?\.?|valid (?:thru|through|until|till|to)|good thru`, x`(?:0?[1-9]|1[0-2]) ?[/-] ?(?:20)?\d{2}(?![/-]?\d)`), flags: 'i', group: 1, score: 0.9, context: { window: 160, before: ['card', 'Card', 'CARD', 'visa', 'Visa', 'VISA', 'master', 'Master', 'amex', 'Amex', 'AMEX', 'debit', 'Debit'] } },
  { id: 'cvc', type: 'CVC', pattern: label(x`cvc2?|cvv2?|cvn|csc|(?:3|three|4|four)[- ]digit(?: security)? (?:code|number)|security digits|(?:code|number|digits) on the back`, x`\d{3,4}`, x`[^\d\n]{0,24}?`), group: 1, score: 0.9 },
  { id: 'cvc-said', type: 'CVC', note: "'verification = 083', 'back three 681', '637 in the verification field'", pattern: x`(?<=(?<!\p{L})(?:verification(?: value| no\.?| number)?|back three|last three(?: digits)?(?: on the back)?|three (?:digits )?on the back)(?:[ :=]{1,3}|[ ]?(?:is|are|was) ))\d{3}(?![\d.,/-]*\d)|(?<![\d.,/-])\d{3}(?= (?:in|into|under|for) (?:the )?(?:verification|security) (?:field|box|number|value))`, flags: 'i', score: 0.85 },
  { id: 'cvc-after', type: 'CVC', note: "'073 (CVV)', '073 is the security code'", pattern: x`(?<![\d.,/-])\d{3,4}(?= ?(?:\(|is (?:the|my) |as (?:the )?|for (?:the )?|[^\d\n]{0,18}next to (?:the )?)(?:cvv|cvc|csc|security code))`, flags: 'i', score: 0.85 },
  said('said-account', 'ACCOUNT_NUMBER', x`(?:bank |checking |chequing |savings? |current |beneficiary |deposit |giro |joint |payee )?(?:accounts?|acct|a/c|acc)\.?`, x`\d(?:[ -]?\d){5,19}`),

  { id: 'ipv6', type: 'IP_ADDRESS', pattern: x`(?<![\w:.])(?:[\da-fA-F]{0,4}:){2,7}[\da-fA-F]{0,4}(?![\w:])`, validate: 'ipv6', score: 0.92 },

  // Phone numbers
  { id: 'phone-us', type: 'PHONE', note: 'US and Canada: (312) 555-0148, +1 312.555.0148, with an extension', pattern: x`${NO_DIGITS_BEFORE}(?:\+?1[ .-]?)?(?:\([2-9]\d{2}\) ?|[2-9]\d{2}[ .-])[2-9]\d{2}[ .-]\d{4}(?:,? ?(?:ext\.?|extension|x) ?\d{1,6})?(?![\w-])`, flags: 'im', score: 0.92 },
  { id: 'phone-international', type: 'PHONE', note: '+ and a country code, 8 to 15 digits', pattern: x`(?:(?<![\w+])\+|${NO_DIGITS_BEFORE}00(?=[1-9]))\d{1,3}(?:[ .-]?\(0?\d{0,4}\))?(?:[ .-]?\d){6,13}(?:,? ?(?:ext\.?|extension|x) ?\d{1,6})?(?![\w-])`, flags: 'im', validate: 'phoneDigits', score: 0.92 },
  { id: 'phone-uk', type: 'PHONE', note: 'UK, Ireland, Australia, New Zealand, South Africa: 07700 900142, (01632) 960 001, 020 7946 0958, 086 555 0133', pattern: x`${NO_DIGITS_BEFORE}(?:\(0\d{1,4}\) ?|0\d{1,4}[ -])\d{3,4}[ -]?\d{3,4}(?:,? ?(?:ext\.?|extension|x) ?\d{1,6})?(?![\w-]| \d)|${NO_DIGITS_BEFORE}07\d{3}[ -]?\d{3}[ -]?\d{3}(?![\w-]| \d)`, flags: 'im', validate: 'phoneDigits', score: 0.9 },
  { id: 'phone-link', type: 'PHONE', note: "The number in a link or in the log of a telephone system: 'sip:01413148378@203.0.113.7', '[01240454445@from-trunk:1]'", pattern: x`(?<=(?<!\w)(?:sips?|tel):)\+?\d[\d.-]{5,16}\d(?![\w.-]*\p{L})(?=\W|$)|(?<=\[)\+?\d{10,15}(?=@[a-z][\w.-]*:\d+\])`, score: 0.9 },
  said('said-phone', 'PHONE', x`phones?|tel(?:ephone)?|mob(?:ile)?|cell(?: ?phone)?|fax|whats ?app|call(?: me| him| her| us)?|ring(?: me| him| her| us)?|text(?: me| him| her| us)?|direct line|landline|contact (?:number|no\.?)|hotline`, x`\+?\(?\d(?:[ ().-]{0,2}\d){6,14}(?:,? ?(?:ext\.?|x) ?\d{1,6})?`),

  said('said-postcode', 'ZIPCODE', x`zip(?: ?code)?|post ?code|postal(?: code)?|eircode`, x`\d{4,6}(?:-\d{4})?|${UK_CODE}|${CA_CODE}|${IE_CODE}`),

  // Birth dates
  { id: 'said-birthdate', type: 'BIRTHDATE', note: "'DOB: 04/17/1958', 'born on 17 April', 'her birthday is March 3'", pattern: x`(?<![\p{L}\p{N}])(?:d\.?o\.?b\.?|date of birth|birth ?date|birth ?day|b-?day|born(?: on)?|née|birth)(?![\p{L}\p{N}])(?! ?(?:party|dinner|lunch|cake|gift|card|present|weekend|do|bash|trip|drinks|celebration))[^\n\d]{0,28}?(${DAY_FLAT})(?![\p{L}\p{N}])`, flags: 'i', group: 1, score: 0.9 },
  { id: 'birthdate-after', type: 'BIRTHDATE', note: "'March 3 is her birthday', '12/05/1990 (DOB)'", pattern: x`(?<![\p{L}\p{N}])${DAY_FLAT}(?=[ ,(]{1,2}(?:is |was |\(?)(?:(?:my|his|her|their|our|the) (?:\p{L}+['’]s )?(?:birthday|b-?day|date of birth|dob|birth ?date)|d\.?o\.?b\.?|(?:\p{L}+['’]s )birthday))`, flags: 'i', score: 0.88 },
  { id: 'birthdate-turns', type: 'BIRTHDATE', note: "'he turned 16 on the 2nd of April', 'she is 70 on 19 November'", pattern: x`(?<![\p{L}\p{N}])(?:turn(?:s|ed|ing)? \d{1,3}|(?:is|was|will be|['’]ll be) [1-9]\d) on (?:the )?(${DAY_FLAT})(?![\p{L}\p{N}])`, flags: 'i', group: 1, score: 0.85 },

  // Passwords, PINs and codes
  { id: 'said-password', type: 'SECRET', note: "'password: sunflower9', 'the wifi password is …', 'pw …'. What stands in quotes counts whole, a phrase if it holds a number or small letters only, a word alone only after a colon or at the end of the sentence.", pattern: label(x`(?:wi-?fi |master |admin |login |root |default |temp(?:orary)? |new |old )?(?:pass ?words?|passwd|pwd|pw|pass ?phrase|pass ?code|pass ?key)`, x`(?<=["'“‘\x60])(?=[^\n"“”\x60]{0,63}\d|\p{Ll}{2,16}(?: \p{Ll}{2,16}){1,9}["'”’\x60])(?![^\n"“”\x60]{0,63}(?<!\p{L})(?:${NO_PASSWORD})(?!\p{L}))[^\s"“”\x60]{1,32}(?: [^\s"“”\x60]{1,32}){1,9}(?=["”\x60]|['’](?!\p{L}))|(?<=["'“‘\x60])[^\s"“”\x60]{3,64}(?=["'”’\x60])|(?!(?<=\w)@)(?=[^\s"'“”‘’\x60,;]{0,63}[\d!@#$%^&*_+=~-])[^\s"'“”‘’\x60,;()<>{}\[\]]{3,64}(?<![.:?])|(?<=[:=]\s{0,3})\p{L}{4,40}(?![\p{L}\p{N}(._=-])|\p{L}{4,40}(?=[.,;!?)]?\s*(?:$|\n))`), flags: 'i', group: 1, validate: 'saidPassword', score: 0.9 },
  { id: 'said-password-brackets', type: 'SECRET', note: "'password iMSs(GZR7maoc)+': brackets inside of it, which are not those of a call", pattern: label(x`(?:pass ?words?|passwd|pwd|pw|pass ?phrase|pass ?code|pass ?key)`, x`(?![a-z_.]+\(|[a-z]+(?:[A-Z][a-z]+)+\()(?=\S*[\d!@#$%^&*_+=~-])[^\s"'“”‘’\x60,;()<>{}\[\]]{1,40}[(\[{][^\s"'“”‘’\x60,;]{1,40}(?<![.:?])`), group: 1, validate: 'saidPassword', score: 0.91 },
  said('said-pin', 'SECRET', x`(?:pin(?: (?:code|number|no\.?))?|combination|combo|lock ?box|key ?safe|key ?pad|buzzer|alarm|passcode|otp)(?: (?:for|to|on|at|of) (?:the |my |our |his |her |their |unit |flat )?[\w'’-]+(?: [\w'’-]+)?)?`, x`\d{2,3}[ -]\d{2,3}(?:[ -]\d{2})?|\d(?:[ -]\d){3,5}|[#*]?\d{4,8}[#*]?`, { validate: 'notYear' }),
  { id: 'opens-with', type: 'SECRET', note: "'the garage opens with 1627', 'the key is in the box. Code's 6049'", pattern: x`(?<=(?<!\p{L})(?:door|gate|garage|box|lock|padlock|safe|alarm|shed|cabinet|locker|keypad|entry|building)(?!\p{L})[^\n]{0,90}(?<!\p{L})(?:(?:opens?|unlocks?|opened|unlocked|comes? on|goes? off) (?:up )?with(?: (?:the )?code)?|code['’]?s|code (?:is|was)) )[#*]?\d{4,8}[#*]?(?![\p{L}\p{N}-]| (?!and |then |or |if |to |for |on |at |but |so |after |before |when )\p{L})`, flags: 'i', score: 0.85, validate: 'notYear' },
  said('said-code', 'SECRET', x`(?:${OPENS})(?: (?:door|gate|pad|box|room|unit))?[ -]?(?:pass)?(?:codes?|pin|combination|combo|key)(?: (?:for|to|on|at) (?:the |my |our |his |her |unit |flat )?[\w'’-]+(?: [\w'’-]+)?)?`, x`\d{2,4}(?:[ -]\d{2,4}){1,3}|\d(?:[ -]\d){3,5}|[#*]?\d{3,8}[#*]?|(?=[A-Za-z-]*\d)(?=[\d-]*[A-Za-z])[A-Za-z0-9]{3,8}(?:-[A-Za-z0-9]{3,8}){0,7}`),
  { id: 'code-alone', type: 'SECRET', note: "', code 4609': a code that no word before it explains", pattern: x`(?<=[,;(–—][ ]?)(?:the |door |gate )?code(?: is| was)?:? ?(#?\d{4,8}#?)(?![\w-])`, flags: 'i', group: 1, score: 0.75 },
  { id: 'recovery-codes', type: 'SECRET', note: 'Recovery codes in groups, also over several lines', pattern: x`(?<!\p{L})${anyCase('(?:recovery|backup|back-up|one-time) (?:code|key|token)s?')}[\s\S]{0,80}?(?<![\w-])((?=[A-Za-z-]*\d)(?=[\d-]*[A-Za-z])[A-Za-z0-9]{4,6}(?:-[A-Za-z0-9]{4,6}){1,7}(?:[ \t]?\n[ \t]*(?=[A-Za-z-]*\d)(?=[\d-]*[A-Za-z])[A-Za-z0-9]{4,6}(?:-[A-Za-z0-9]{4,6}){1,7})*)(?![\w-])`, group: 1, score: 0.9 },
  { id: 'seed-phrase', type: 'SECRET', note: 'The words that open a wallet', pattern: x`(?<![\p{L}])(?:seed|recovery|mnemonic|wallet) phrase[^\n\p{L}]{0,6}(?:is[ :]{1,2})?((?:[a-z]{3,8}[ ,\n]{1,2}){11,23}[a-z]{3,8})(?![\p{L}])`, flags: '', group: 1, score: 0.92 },

  { id: 'prefixed-key', type: 'SECRET', note: "'the staging key was stg_Qx84m3vL7kN2f6wJ9a': a mark of the service, then letters and digits at random", pattern: x`(?<=(?<!\p{L})(?:keys?|tokens?|secrets?|credentials?)(?!\p{L})[^\n]{0,80}[\s"'“‘\x60=:(])(?:[a-z]{2,8}[_-]){1,3}(?=[A-Za-z]*\d)(?=[a-z\d]*[A-Z])(?=[A-Z\d]*[a-z])[A-Za-z\d]{16,64}(?![\w-])`, flags: '', score: 0.88 },

  // Accounts of people on computers and services
  { id: 'path-user', type: 'USER_ID', note: "The user in a path: /home/mkhan/, /Users/mkhan/, C:\\Users\\mkhan\\", pattern: x`(?:/home/|/Users/|[A-Za-z]:(?:\\{1,2}|/)Users(?:\\{1,2}|/))([\p{L}\p{N}][\p{L}\p{N}._-]{1,31})(?=[/\\\s:"'\x60)]|$)`, group: 1, validate: 'person', score: 0.92 },
  { id: 'shell-user', type: 'USER_ID', note: "The user of a prompt or a remote login: 'mkhan@build-07:~$', 'ssh mkhan@…'", pattern: x`(?:(?<=^|\n)[ \t]*(?:\([\w.-]+\) )?|(?<![\w-])(?:ssh|scp|sftp|rsync|mosh|ssh-copy-id)(?: -\S+(?: [\w./-]+)?){0,3} )([a-z_][\w.-]{1,31})(?=@[\w.-]+(?::[~/][^\n]{0,120}?[$#%]|[:\s]|$))`, group: 1, validate: 'person', score: 0.9 },
  { id: 'said-user', type: 'USER_ID', note: "'username: mkhan', 'logged in as mkhan'. A word without a digit or a mark counts only after 'as', 'is' or a colon.", pattern: label(x`user ?names?|user ?ids?|(?<!last )log-?in(?: name| id)?|(?:logged|logging|signed|signing|signs?) in (?:as|with)|logs? in as|signed? in (?:as|with)|sign(?:ed)? up as|screen ?name|gamer ?tag|user handle`, x`(?:@|(?=[\p{L}\p{N}_.-]*(?:[\d_]|\.\p{L}))|(?<=(?:[:="'“‘\x60]|(?<!\p{L})(?:is|as|with|was))\s{0,3}))[\p{L}\p{N}][\p{L}\p{N}_.-]{2,31}(?<![.-])(?![(=:/]|\.\p{L})`), flags: 'i', group: 1, validate: 'person', score: 0.88 },
  { id: 'said-handle', type: 'USER_ID', note: "'insta: sunny.bakes', 'my github is ruien-l'. The value has a digit or a mark in it, as a word may follow the name of a service.", pattern: label(x`handle|account name|nick(?:name)?|skype|telegram|discord|venmo|cash ?app|zelle|snap(?:chat)?|insta(?:gram)?|ig|twitter|tik ?tok|git ?(?:hub|lab)|reddit|steam(?: id)?|psn|xbox(?: live)?|kik|we ?chat(?: id)?|line id|mastodon|bluesky|strava|twitch|slack|user|profile`, x`@[\p{L}\p{N}_][\p{L}\p{N}_.-]{1,31}(?<![.-])|(?=[\p{L}\p{N}_.-]*(?:[\d_]|\.\p{L}))(?=[\d_.-]*\p{L})[\p{L}\p{N}][\p{L}\p{N}_.-]{2,31}(?<![.-])(?![(=:/]|\.\p{L})`), flags: 'i', group: 1, validate: 'person', score: 0.85 },
  { id: 'handle', type: 'USER_ID', note: "@name. Not '@pytest.fixture' at the start of a line, '@types/node' or '@here'.", pattern: x`(?<![\p{L}\p{N}@./\\_-])(?<!(?:^|\n)[ \t]*(?=@[\w.]+(?:\(|[ \t]*(?:\n|$))))@(?=[\w.]*[a-z])[A-Za-z0-9_](?:[\w.]{0,29}[A-Za-z0-9_])?(?![\w@/(-]|\.\w)`, validate: 'person', score: 0.8 },
  { id: 'chat-speaker', type: 'USER_ID', note: "Who writes in a chat log: '17:48 pao.reyes: …', '<mkhan_>'", pattern: x`(?:^|\n)[ \t]*\[?\d{1,2}:\d{2}(?::\d{2})?(?: ?[AaPp][Mm])?\]?[ \t-]{1,3}<?(@?(?=[\w.-]*[\d_.])[A-Za-z][\w.-]{2,30})(?=>|:)`, group: 1, validate: 'person', score: 0.85 },

  // Numbers an organisation gives a person
  said('said-id', 'GENERIC_ID', x`(?:${ID_OWNERS})(?:['’]s)?[ _-]?(?:id(?:entification)?|numbers?|no\.?|num|nbr|#|ref(?:erence)?|code|file)(?: number| no\.?| #)?|mrn|npi|mprn|mpan|gprn|payroll|policy|staff|employee|badge|membership`, x`(?:(?:[A-Z]{1,6}[-/ ]?){1,3}|[a-z]{1,4}-?)?\d[\dA-Z]*(?:[-/.][\dA-Z]+|-[a-z][\dA-Z]*(?:-[a-z]{1,2})?|-[A-Z]?[a-z]{1,2}){0,4}(?: \d{3,4}(?!\d| ?(?:am|pm|times|people|hours|of))){0,3}`, { validate: 'idLike', score: 0.86 }),
  { id: 'mrn', type: 'GENERIC_ID', note: 'Medical record number with its label in it: MRN-662318', pattern: x`(?<![\w-])MRN-?\d{5,10}(?![\w-])`, score: 0.86 },

  // Vehicles
  { id: 'uk-plate', type: 'VEHICLE_NUMBER', note: 'UK plates since 2001: KD26 XWV', pattern: x`(?<![A-Za-z0-9-])[A-HJ-PR-Y][A-HJ-PR-Y]\d{2} [A-HJ-PR-Z]{3}(?![A-Za-z0-9-])`, score: 0.85 },
  { id: 'vin', type: 'VEHICLE_NUMBER', note: 'Vehicle identification number, by its check digit', pattern: x`(?<![A-Za-z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Za-z0-9])`, validate: 'vin', score: 0.95 },
  said('said-vin', 'VEHICLE_NUMBER', x`vin(?: number| no\.?)?|chassis(?: number| no\.?)?`, x`(?=(?:[A-Za-z]*\d){4})[A-HJ-NPR-Za-hj-npr-z0-9]{11,17}`),
  { id: 'said-plate', type: 'VEHICLE_NUMBER', pattern: label(x`(?:licen[cs]e |number |registration |reg\.? |vehicle )?plates?(?: (?:number|no\.?|#))?|(?:vehicle |car |van )?(?:registration|reg|rego)(?: (?:number|no\.?|plate|#))?|tag(?: number| no\.?| #)`, x`\d{2,3}-[A-Z]{1,2}-\d{1,6}|(?=[A-Z -]{0,9}\d)(?=[\d -]{0,8}[A-Z])[A-Z0-9]{1,4}(?:[ -]?[A-Z0-9]{1,4}){1,2}`), group: 1, score: 0.88 },

  { id: 'vehicle-plate', type: 'VEHICLE_NUMBER', note: "'the old white van ZQJ 716 is ours'", pattern: x`(?<=(?<!\p{L})(?:[Vv]an|[Cc]ar|[Tt]ruck|[Ll]orry|[Tt]axi|[Cc]ab|[Mm]inibus|[Pp]ick-?up|[Mm]otorbike|[Ss]cooter|[Tt]railer|[Uu]te|[Jj]eep|SUV)[ ,:(]{1,2})(?:[A-Z]{3}[ -]?\d{3,4}|[A-Z]{2}\d{2} ?[A-Z]{3}|\d{3}[ -]?[A-Z]{3}|\d[A-Z]{3}\d{3})(?![\w-])`, flags: '', score: 0.8 },
  { id: 'indian-plate', type: 'VEHICLE_NUMBER', note: 'Indian plate: state, office, letters, number', pattern: x`(?<![A-Za-z0-9-])${INDIAN_STATE}[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{4}(?![\w-])`, score: 0.88 },
  { id: 'irish-plate', type: 'VEHICLE_NUMBER', note: 'Irish plate: year, county, number', pattern: x`(?<![\w-])\d{2}[12]?-(?:C|CE|CN|CW|D|DL|G|KE|KK|KY|L|LD|LH|LK|LM|LS|MH|MN|MO|OY|RN|SO|T|TN|TS|TH|W|WH|WX|WW|WD)-\d{1,6}(?![\w-])`, score: 0.88 },

  // Links to the page of one person
  { id: 'profile-link', type: 'URL', note: 'the page of a person: /people/grace-cooper, /@ollie.b, profiles.example.org/ruien_l', pattern: PROFILE, score: 0.85 },
  { id: 'profile-page', type: 'URL', note: 'a page under it: x.com/oliviabennett/status/18342, paypal.me/obennett/25', pattern: PROFILE_PAGE, score: 0.85 },

  // Blood types and religions of people
  { id: 'blood-type', type: 'ATTRIBUTE', note: "'O negative', 'AB+'. A and B need a word about blood near, as 'a positive test' is none.", pattern: x`(?<![\p{L}\p{N}+-])(?:(?:AB|O)[ -]?(?:positive|negative|pos|neg)(?!\p{L})|(?:A|B)[ -]?(?:positive|negative)(?=[^\n]{0,60}\bblood)|(?<=(?:blood|donor|transfusion|rhesus|type|group)[^\n]{0,40})(?:AB|A|B|O)(?:[ -]?(?:positive|negative|pos|neg)(?!\p{L})|(?: ?rh ?| )?[+−](?![\p{L}\p{N}])|(?: ?rh ?)?-(?![\p{L}\p{N}])))`, flags: 'i', score: 0.88 },
  { id: 'blood-cell', type: 'ATTRIBUTE', note: "A cell of a table that holds nothing else: O-, AB+. The others may be grades.", pattern: x`(?<=(?:^|[\t|,;"\n]) ?)(?:AB|O)[+−-](?= ?(?:$|[\t|,;"\r\n]))`, flags: '', score: 0.8 },
  { id: 'religion', type: 'ATTRIBUTE', note: "'I'm Muslim', 'she is a practising Catholic', 'religion: Sikh'", pattern: x`(?<=(?<!\p{L})(?:i['’]?m|i am|he['’]?s|she['’]?s|he is|she is|they['’]?re|they are|we['’]?re|we are|(?:is|was|are|were|am) (?:a |an )?(?:practi[sc]ing|devout|strict|observant|lapsed|born-again)|practi[sc]ing|devout|observant|raised|converted to|religion|faith|as an?|being|both|family is|parents are|husband is|wife is)[ :]{1,2}(?:a |an |also |both )?)${RELIGION}(?!\p{L}| (?:church|school|charity|history|music|studies|holiday|calendar|art|food|dish|restaurant|hospital|university|festival))`, flags: 'i', score: 0.85 },
  { id: 'religion-put', type: 'ATTRIBUTE', note: "'they asked for my religion and I put Sikh'", pattern: x`(?<=(?<!\p{L})(?:religion|faith)(?!\p{L})[^\n]{0,70} (?:put|wrote|ticked|entered|said|chose|selected|answered|typed|marked) (?:down )?["“'‘]?)${RELIGION}(?!\p{L})`, flags: 'i', score: 0.8 },
];

/** Postal codes. They count no more than what the model finds, so that one in an address stays a part of it. */
export const POSTCODES: readonly RuleSpec[] = [
  { id: 'postcode-uk', type: 'ZIPCODE', pattern: x`(?<![A-Za-z0-9-])(?:GIR 0AA|[A-PR-UWYZ][A-HK-Y]?\d[\dA-HJKMNPR-Y]? \d[ABD-HJLNP-UW-Z]{2})(?![A-Za-z0-9-])`, score: 0.85 },
  { id: 'postcode-ca', type: 'ZIPCODE', pattern: x`(?<![A-Za-z0-9-])[ABCEGHJ-NPRSTVXY]\d[A-Z] \d[A-Z]\d(?![A-Za-z0-9-])`, score: 0.85 },
  { id: 'postcode-ie', type: 'ZIPCODE', pattern: x`(?<![A-Za-z0-9-])(?:[AC-FHKNPRTV-Y]\d\d|D6W) (?=[A-Z]*\d)(?=\d*[A-Z])[\dAC-FHKNPRTV-Y]{4}(?![A-Za-z0-9-])`, score: 0.8 },
];

/**
 * Patterns with loose edges: a street and what follows it. What they find counts no more than what the model finds, and
 * refine.ts joins the two, as either may see more of an address.
 */
const NAME_PART = x`(?:(?:St|Mt|Ft|Dr|[A-Z])\.|[\p{L}\d][\p{L}\d'’-]*)`;
const SIDE = x`(?:[NSEW]|[NS][EW]|[Nn]orth|[Ss]outh|[Ee]ast|[Ww]est)`;
const NUMBER = x`\d{1,6}[A-Za-z]?(?:[-–/]\d{1,5}[A-Za-z]?)?`;
const HOUSE = x`(?:${anyCase(x`(?:h(?:ouse)?\.? ?no\.?|plot(?: no\.?)?|door no\.?|bldg\.?|building)`)} ?|#)`;
const FLAT_BEFORE = x`(?:${UNIT} ?#? ?[\w-]{1,6}(?:,| -)? )`;
/** With no number of a house after it the flat has one: 'Unit 4 Duke Street', not 'the building on Duke Street' */
const FLAT_ONLY = FLAT_BEFORE.replace(x`[\w-]{1,6}`, x`(?=[\w-]{0,5}\d|[A-Z]\b)[\w-]{1,6}`);
/** A street with capital letters. Any word may be a part of its name. */
export const STREETS = new RegExp(
  x`(?<![\p{L}\p{N}/.-]|\d:|(?<!\p{L})(?:[Dd]ay|[Ss]tage|[Ss]tep|[Ww]eek|[Pp]hase) )(?:(?:${FLAT_BEFORE}?${HOUSE}?${NUMBER},? |${FLAT_ONLY})(?!(?:Reorder|Data|Price|Selling|Starting|Access|Action|Boiling|Melting) Point)(?:${SIDE}\.? )?(?:(?=\p{Lu}|\d)${NAME_PART} ){1,5}(?:${anyCase(STREET)})\b\.?(?: ${SIDE}\b\.?)?|[Pp]\.? ?[Oo]\.? ?[Bb][Oo][Xx] \d{1,6})`,
  'gu',
);
/** A street in small letters: fewer words, and a word that is hardly anything else than a street */
export const SMALL_STREETS = new RegExp(
  x`(?<![\p{L}\p{N}/.-]|\d:)(?:(?:flat|unit|apt|apartment|suite) ?#? ?[\w-]{1,6},? )?\d{1,6}[a-z]?(?:[-/]\d{1,5})? (?:(?:n|s|e|w|north|south|east|west)\.? )?(?:(?!(?:minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|miles?|kms?|meters?|metres?|feet|foot|ft|lanes?|more|other|people|cars|of|to|and|or|in|at|on|x|the|a|an|both|directions?|btw|between|from|for|is|was|way|st|nd|rd|th|am|pm|per|times|different|new|old|busy|main|bus|stops?)\b)[a-z][a-z'’-]* ){1,3}(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|close|crescent|cres|terrace|highway|hwy|parkway|loop|place|way)\b\.?(?! (?:from|away|and|of|to)\b)`,
  'gu',
);
export const ADDRESS_TAIL = new RegExp(x`^${FLAT}?(?:${TAIL}|${TOWNS})(?![\p{L}\p{N}])`, 'u');
export const ADDRESS_FLAT = new RegExp(x`^${FLAT}(?![\p{L}\p{N}])`, 'iu');
const BREAK = x`(?:[ \t]*,[ \t]*|[ \t]*\r?\n[ \t]*)`;
const COUNTRY = x`(?:U\.?S\.?A?\.?|United States(?: of America)?|U\.?K\.?|United Kingdom|England|Scotland|Wales|(?:Northern )?Ireland|Canada|Australia|New Zealand|India|Singapore|South Africa)`;
/**
 * The town of an address with its state (1, 2), and the postal code after it (3): 214 Maple Street, Springfield, IL 62704.
 * After a street it needs no comma before it.
 */
export const TOWN_IN_ADDRESS = new RegExp(
  x`(?:(?<=\S)${BREAK}|(?<=(?<!\p{L})(?:${anyCase(STREET)})\.?(?: ${SIDE}\.?)?) (?!(?:[NSEW]|[NS][EW])\b))(${TOWN}?)(?:${JOIN}(${STATE})(?![\p{L}\p{N}]))?(?:${JOIN}(${ZIP}))?(?:${JOIN}${COUNTRY})?$`,
  'du',
);
/** Where a town would be, but rather a street or a building: Flat 4, Bramley House SE1 2AB */
export const NO_TOWN = new RegExp(
  x`(?<!\p{L})(?:${STREET}|house|building|bldg|towers?|cottages?|hall|mills?|lodge|farm|barn|manor|rectory|block|cent(?:re|er)|office|campus|college|school|hospital|hotel|chambers|mansions?|apartments|flats|works|studios?|villas?|institute|library|church|station)\.?(?: ${SIDE}\.?)?$`,
  'iu',
);
/** The larger towns that end like a building */
export const LIKE_BUILDING = /^(?:Brooklyn Center|College Station|Falls Church|Fort Mill|Newton Cent(?:er|re)|Owings Mills|Rockville Centre|State College)$/i;
/** Towns with a state after them end so too: Mountain View, CA */
export const TOWN_OR_STREET = /(?<!\p{L})(?:place|way|terrace|square|gardens?|grove|hill|view|crossing|point|ridge|bend|cove|glen|heights|green|park)$/iu;
/** The end of a street before a town: 12 Park Lane Court Springfield, where Lane is not the last word of the street */
export const STREET_GOES_ON = new RegExp(x`(?<!\p{L})(?:${STREET})\.? `, 'iu');
export const ONLY_FLAT = new RegExp(x`^${UNIT} ?#? ?[\w-]{1,6}$`, 'u');
/** The same in small letters, where only a state makes a town out of the words before it */
export const SMALL_TAIL = new RegExp(
  x`^${FLAT}?(?:${JOIN}[a-z][a-z'’-]+(?: [a-z'’-]+){0,2}${JOIN}(?:${STATE}(?:${JOIN}${ZIP})?|\d{5}|${UK_CODE}|${CA_CODE})|(?:, (?!(?:thanks|thank|please|pls|plz|cheers|ok|okay|btw|call|ring|text|and|but|or|so|then|i|we|you|he|she|it|they|the|my|our|if|when|which|who|where|not|no|yes|also|near|next|opposite|behind|apt|flat|unit|mate|love|dear|hi|hello|same|just|is|was|with|for|from)\b)[a-z][a-z'’-]+(?: [a-z'’-]+){0,2}){1,3}(?=[.,;:)]|\s*(?:\n|$)))(?![\p{L}\p{N}])`,
  'iu',
);
