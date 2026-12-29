/**
 * The kinds that are only masked when the user turns them on: organizations, places, dates, times, amounts, departments,
 * positions and majors. The model knows the first three, the patterns here find the others and the days it passes over.
 * All of them are marked `aside`, so they give way to every other find (detectAll in @hahoe/core).
 */
import type { Span } from '@hahoe/core';
import { clockApart } from '@hahoe/ko';
import { DAY } from './rules';

const x = String.raw;

/** Kinds of the model that only a user turns on */
export const ASIDE: ReadonlySet<string> = new Set(['ORGANIZATION', 'PLACE', 'DATE']);

const FIELD = x`(?:accounts(?: payable| receivable)?|accounting|administration|admin|analytics|billing|business development|communications|compliance|customer (?:care|experience|service|success|support)|data|design|engineering|facilities|finance|hr|human resources|information technology|it|legal|logistics|maintenance|marketing|operations|payroll|pr|procurement|product|public relations|purchasing|quality assurance|qa|r&d|research(?: and development)?|risk|sales|security|supply chain|tech(?:nical)? support|technology|training)`;
const FIELDS = x`${FIELD}(?:(?: and | & |/)${FIELD})?`;
const UNIT = x`(?:department|dept|division|team|unit|office)`;
/** 'Head of Sales', and of 'Head of Sales Department' only the first word: the department is a kind of its own */
const OF = x` of ${FIELDS}(?!(?:(?: and | & |/)${FIELD})? ${UNIT})`;
const RANK = x`(?:acting |assistant |associate |chief |deputy |executive |general |global |head |interim |junior |lead |managing |principal |regional |senior |staff |vice )`;
/** What people are at work. Words that also mean anybody (assistant, member, partner) only count behind a field or a rank. */
const JOB = 'accountant|administrator|analyst|architect|auditor|bookkeeper|controller|consultant|coordinator|designer|developer|director|engineer|foreman|manager|officer|paralegal|programmer|receptionist|recruiter|representative|secretary|specialist|strategist|superintendent|supervisor|technician|treasurer';
const HELPER = 'assistant|associate|clerk|lead|partner|president|rep|scientist';
const CRAFT = x`(?:account|application|art|branch|brand|content|creative|data|devops|electrical|front-?end|back-?end|full-?stack|graphic|mechanical|network|office|plant|program|project|research|shift|site|software|store|systems?|team|ux|warehouse|web)`;
const MAJOR = x`(?:accounting|anthropology|architecture|art history|astronomy|biochemistry|biology|biomedical engineering|business(?: administration)?|chemical engineering|chemistry|civil engineering|communications|computer (?:engineering|science)|criminology|data science|economics|education|electrical engineering|english(?: literature)?|environmental science|finance|geography|geology|graphic design|history|industrial design|international relations|journalism|law|linguistics|literature|marketing|mathematics|maths?|mechanical engineering|medicine|music|nursing|pharmacy|philosophy|physics|political science|psychology|public health|sociology|software engineering|statistics|theology)`;

/** A number or a time that a range starts with: 09:00-17:00, 3-5 pm, 10 to 20 people */
const RANGE = (first: string) => x`(?:${first} ?(?:[-–]|to) ?)?`;
const CLOCK = x`(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?(?!:?\d)(?: ?[ap]m| ?[ap]\.m\.|z(?![\p{L}\p{N}]))?`;
const HOUR = x`(?:1[0-2]|0?[1-9])(?: ?(?:[ap]m|[ap]\.m\.))?`;
const COUNT = x`\d{1,12}(?:\.\d{1,4})?`;

const DAYS = new RegExp(x`(?<![\p{L}\p{N}/.-]|\bv(?:ersion)?\.? )(?:${DAY})(?!(?!T\d)[\p{L}\p{N}]|[/.:-]\d| ?[ap]\.?m\b)`, 'giu');

const word = (pattern: string) => new RegExp(x`(?:(?<=\dT)|(?<![\p{L}\p{N}_@/.+-]))(?:${pattern})(?![\p{L}\p{N}_@]|-\p{L}|\.\p{L})`, 'giu');

const PATTERNS: readonly (readonly [type: string, pattern: RegExp])[] = [
  ['TIME', word(x`${RANGE(x`(?:${CLOCK}|${HOUR})`)}(?:${CLOCK}|(?:1[0-2]|0?[1-9]) ?(?:[ap]m|[ap]\.m\.|o['’]clock))|noon|midnight`)],
  ['QUANTITY', word(x`\d{1,3}(?:,\d{3}){1,4}(?:\.\d{1,4})?|${RANGE(COUNT)}${COUNT}(?: ?%| per ?cent)`)],
  ['QUANTITY', word(x`${RANGE(COUNT)}${COUNT}(?= (?:people|persons|users|employees|customers|clients|members|students|patients|guests|visitors|participants|items|units|copies|pieces|boxes|orders|tickets|pages|seats|times|days|weeks|months|years|hours|minutes|seconds|kg|km|miles|meters|metres|tons|tonnes|pounds)\b)`)],
  ['POSITION', word(x`chief (?:[a-z]{2,14} ){1,2}officer|(?:senior |executive )?vice president(?:${OF})?|(?:head|director|manager|vp)${OF}|head(?= of (?:the |our )?${FIELDS} ${UNIT})`)],
  ['POSITION', word(x`${RANK}{0,2}(?:(?:${FIELDS}|${CRAFT}) ){0,2}(?:${JOB})`)],
  ['POSITION', word(x`(?:${RANK}{1,2}|(?:${FIELDS}|${CRAFT}) )(?:${HELPER})`)],
  ['POSITION', /(?<![\p{L}\p{N}_])(?:CEO|CFO|COO|CTO|CIO|CMO|CISO|EVP|SVP|VP)(?![\p{L}\p{N}_])/gu],
  ['DEPARTMENT', word(x`${FIELDS} ${UNIT}|(?:department|division|office) of (?:the )?${FIELDS}`)],
  ['MAJOR', word(x`(?<=\b(?:major|majors|majored|majoring|minor|minored|minoring|degree|bachelor['’]s|master['’]s|doctorate|bsc?|ba|msc?|ma|mba|ph\.?d\.?) (?:in|of) )${MAJOR}|${MAJOR}(?= (?:major|majors|degree|graduate|student)\b)`)],
];

/** 10.45.12 is a version and no day, and 'the director of it all' leads no IT */
function isMeant(type: string, value: string): boolean {
  if (type !== 'DATE') return !/\bit\b/.test(value);
  if (/[^\d./-]/.test(value)) return true;
  const [a, b, c] = value.split(/[-/.]/).map(Number);
  if (!c) return true;
  const [one, two] = a! > 99 ? [b!, c] : [a!, b!];
  return Math.min(one, two) > 0 && Math.min(one, two) < 13 && Math.max(one, two) < 32;
}

/** The days that are written out. The point behind 'on 4 Jun.' ends the sentence. */
const daysIn = (text: string): Span[] =>
  [...text.matchAll(DAYS)]
    .map((m) => [m.index, m[0].replace(/\.$/, '')] as const)
    .filter(([, value]) => isMeant('DATE', value))
    .map(([start, value]) => ({ start, end: start + value.length, type: 'DATE', source: 'model', score: 0.6 }));

/** The kinds a user turns on: those of the model that were left over, then what the patterns find beside them and `found` */
export function findAside(text: string, model: readonly Span[], found: readonly Span[]): Span[] {
  const taken = new Uint8Array(text.length);
  for (const s of found) taken.fill(1, s.start, s.end);
  const out: Span[] = [];
  const add = (s: Span) => {
    if (s.end <= s.start || taken.subarray(s.start, s.end).includes(1)) return;
    taken.fill(1, s.start, s.end);
    out.push({ ...s, aside: true });
  };
  for (const s of model) if (ASIDE.has(s.type) && s.type !== 'DATE') add(s);
  // The model may see a part of a day, and the patterns not the weekday before it: Friday, 3 March '26
  const days: Span[] = [];
  for (const s of [...model.filter((s) => s.type === 'DATE'), ...daysIn(text)].sort((a, b) => a.start - b.start)) {
    const last = days.at(-1);
    if (last && s.start < last.end) last.end = Math.max(last.end, s.end);
    else days.push({ ...s });
  }
  days.flatMap((d) => clockApart(text, d)).forEach(add);
  for (const [type, pattern] of PATTERNS) {
    for (const m of text.matchAll(pattern)) if (isMeant(type, m[0])) add({ start: m.index, end: m.index + m[0].length, type, source: 'model', score: 0.6 });
  }
  return out;
}
