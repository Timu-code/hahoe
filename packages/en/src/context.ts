import type { Span } from '@hahoe/core';
import { type Field } from './fields';
import { kindOfKey, readsAsName } from './keys';
import { usesCapitals } from './names';
import { withoutEnd } from './trim';
import { ALSO_WORDS, FIRST_WORDS, NOT_NAMES } from './words';

/** What the finds tell of the rest of the text: who else speaks in a chat, what else stands in a column of names, whose login 'gcooper' is */
export function fromContext(text: string, found: readonly Span[], fields: readonly Field[]): Span[] {
  const taken = new Uint8Array(text.length);
  for (const s of found) taken.fill(1, s.start, s.end);
  // Whether the model found all of it, or a part that reaches beyond it
  const covered = (start: number, end: number) => [...found, ...out].some((s) => s.start < end && start < s.end && (s.start < start || end < s.end || s.end - s.start === end - start));
  const names = found.filter((s) => s.type === 'NAME').map((s) => text.slice(s.start, s.end));
  const out: Span[] = [];
  const add = (start: number, end: number, type: string, score: number, once = false) => {
    if (end <= start || (taken.subarray(start, end).includes(1) && covered(start, end))) return;
    taken.fill(1, start, end);
    out.push({ start, end, type, source: 'model', score, ...(once && { once }) });
  };
  speakers(text, names, add, out);
  relatives(text, add);
  firstWords(text, add);
  senders(text, found, add);
  columnMates(text, found, fields, add);
  nameParts(text, names, add);
  logins(text, names, add);
  tails(text, found, add);
  codesOfAddresses(text, found, add);
  return out;
}

type Add = (start: number, end: number, type: string, score: number, once?: boolean) => void;

const WHO = String.raw`[\p{L}@][\p{L}\p{M}\p{N}'’._@-]*(?:,? [\p{L}][\p{L}\p{M}'’.-]*){0,3}`;
/** Lines of a chat: '[12/11/2026, 18:02:11] Will: …', '12/11/2026, 18:02 - Will: …', '18:02 Will: …', 'Will 18:02: …', 'Will: …' */
const STAMPED = new RegExp(String.raw`^[ \t>]*(?:\[\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},? \d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?: ?[AP]M)?\]|\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},? \d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?: ?[AP]M)?(?: -)?) (${WHO}): `, 'gimu');
const TIMED = new RegExp(String.raw`^[ \t>]*[[(]?\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?: ?[ap]\.?m\.?)?[\])]? {1,3}(${WHO}): `, 'gimu');
const AFTER = new RegExp(String.raw`^[ \t>]*(${WHO}) {1,3}[[(]?\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?: ?[ap]\.?m\.?)?[\])]?: `, 'gimu');
const BARE = new RegExp(String.raw`^[ \t>]*(${WHO}): \S`, 'gimu');
const NOBODY = /^(?:dispatch(?:er)?|rider|courier|chat|group|clerk|cashier|guard|porter|control(?:ler)?|crew|kitchen|bar|chair(?:man|woman|person)?|secretary|treasurer|judge|pharmacist|neighbou?r|tutor|vet|chef|cook|cleaner|caretaker|visitor|passenger|witness|officer|police|pupil|child|voice|machine|alert|reminder|tip|example|shop|desk|front desk|reception|caller|operator|sales|seller|buyer|host|interviewer|interviewee|narrator|staff|office|help ?desk|service|trainer|coach|moderator|mod|speaker(?: \w+)?|person \w+|(?:user|speaker|person|player|agent) ?\d+|https?|system|bot|admin|support|agent|server|host|me|you|unknown|note|notes|assistant|user|human|chatgpt|claude|gemini|ai|q|a|question|answer|to|from|cc|re|subject|date|time|where|when|what|who|why|how|total|error|info|warn|warning|debug|update|edit|ps|p\.s|step \w+)$/i;

/** A line of a log and not of a chat: '[2026-12-11 18:02:11] WARN token expired: …' */
const LEVEL = /^(?:TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERR(?:OR)?|FATAL|CRITICAL)\b/;

/** Everybody who speaks in a chat, once it is clear that it is one: by the stamps of an export, a speaker who comes back, or one who is a known name */
function speakers(text: string, names: readonly string[], add: Add, found: Span[]) {
  const wordsOf = (s: string) => s.toLowerCase().split(/[\s,._-]+/).filter(Boolean);
  const known = [...new Set(names)].map(wordsOf);
  for (const [re, sure] of [[STAMPED, true], [TIMED, false], [AFTER, false], [BARE, false]] as const) {
    const all = [...text.matchAll(re)];
    const lines = all.filter((m) => !LEVEL.test(m[1]!) && !NOBODY.test(m[1]!) && !NOT_NAMES.has(m[1]!.toLowerCase()) && !kindOfKey(m[1]!));
    const times = new Map<string, number>();
    for (const m of lines) times.set(m[1]!, (times.get(m[1]!) ?? 0) + 1);
    const back = [...times.values()].filter((n) => n > 1).length;
    const met = [...times.keys()].map(wordsOf).filter((who) => known.some((n) => n.every((w) => who.includes(w)))).length;
    // Lines without a time are a chat only where the speakers take turns and one of them is known
    const chat = sure || (re !== BARE ? back > 0 || met > 0 : all.length > 2 && back > 0 && met > 0);
    if (!chat) continue;
    for (const m of lines) {
      const who = m[1]!;
      const start = m.index + m[0].indexOf(who);
      const login = /[\d_@]|\p{L}[.]\p{L}{2}/u.test(who);
      // The model often finds only the first half of otis.afterwork
      if (login) found.push({ start, end: start + who.length, type: 'USER_ID', source: 'model', score: 0.99 });
      else add(start, start + who.length, 'NAME', 0.8, ALSO_WORDS.has(who.toLowerCase()));
    }
  }
}

const shapeOf = (value: string) => value.replace(/\p{Lu}/gu, 'A').replace(/\p{Ll}/gu, 'a').replace(/\d/g, '9');

/** The rest of a column of which the model found the half: the last name in a column of names, the third of three staff numbers */
function columnMates(text: string, found: readonly Span[], fields: readonly Field[], add: Add) {
  const columns = new Map<string, Field[]>();
  for (const f of fields) if (f.column) columns.set(f.column, [...(columns.get(f.column) ?? []), f]);
  for (const cells of columns.values()) {
    if (cells.length < 3 || cells[0]!.kind === 'OTHER') continue;
    const kinds = cells.map((c) => found.find((s) => s.start <= c.start && c.end <= s.end + 1)?.type);
    for (const type of new Set(kinds)) {
      if (!type || kinds.filter((k) => k === type).length * 2 < cells.length || kinds.filter((k) => k === type).length < 2) continue;
      const shapes = new Set(cells.filter((_, i) => kinds[i] === type).map((c) => shapeOf(text.slice(c.start, c.end))));
      cells.forEach((c, i) => {
        const value = text.slice(c.start, c.end);
        if (!kinds[i] && (type === 'NAME' ? readsAsName(value) : shapes.has(shapeOf(value)))) add(c.start, c.end, type, 0.7);
      });
    }
  }
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The first or the last name of somebody whose full name is known. Not a word such as Will or Grace, which may be the word. */
function nameParts(text: string, names: readonly string[], add: Add) {
  const parts = new Set(names.flatMap((n) => (/\s/.test(n) ? n.split(/[\s,]+/) : [])).filter((p) => p.length > 2 && /^[\p{L}'’-]+$/u.test(p) && !ALSO_WORDS.has(p.toLowerCase()) && !NOT_NAMES.has(p.toLowerCase()) && /\p{Lu}/u.test(p[0]!)));
  for (const p of parts) for (const m of text.matchAll(new RegExp(String.raw`(?<![\p{L}\p{N}@._-])(?:\p{Lu}\. ?)?${escape(p)}(?![\p{L}\p{N}@_-])`, 'gu'))) add(m.index, m.index + m[0].length, 'NAME', 0.7);
  // 'Hafsa Bakare' at the end of a line or a cell, where Hafsa stands alone elsewhere
  for (const n of new Set(names)) {
    if (!/^\p{Lu}[\p{L}'’-]{2,}$/u.test(n) || ALSO_WORDS.has(n.toLowerCase()) || NOT_NAMES.has(n.toLowerCase())) continue;
    for (const m of text.matchAll(new RegExp(String.raw`(?<![\p{L}\p{N}@._-])${escape(n)} (\p{Lu}[\p{L}'’-]{2,})(?=$|[\n\r\t|"]| {2})`, 'gu'))) if (!NOT_NAMES.has(m[1]!.toLowerCase())) add(m.index, m.index + m[0].length, 'NAME', 0.7);
  }
}

const LETTERS: Record<string, string> = { ł: 'l', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i' };
const simple = (s: string) => s.toLowerCase().replace(/[łøđðþßæœı]/g, (c) => LETTERS[c]!).normalize('NFD').replace(/[^a-z]/g, '');

/** An account that is made of a known name: gcooper, grace.cooper2 */
function logins(text: string, names: readonly string[], add: Add) {
  const made = new Set<string>();
  const sites = new Set<string>();
  for (const n of names) {
    const words = n.split(/[\s,]+/).map(simple).filter(Boolean);
    if (words.length < 2) continue;
    const [f, l] = [words[0]!, words.at(-1)!];
    for (const m of [f + l, l + f, f[0]! + l, l + f[0]!, f + l[0]!]) if (m.length > 4) made.add(m);
    if (f.length + l.length > 6) [f + l, words.join('')].forEach((m) => sites.add(m));
  }
  if (!made.size) return;
  for (const m of text.matchAll(/(?<![\p{L}\p{N}@._/-])[a-z][a-z._-]{3,30}\d{0,4}(?![\p{L}\p{N}@_-]|\.\p{L})/gu)) {
    const value = withoutEnd(m[0], /[._-]/);
    if (made.has(value.replace(/[\d._-]/g, ''))) add(m.index, m.index + value.length, 'USER_ID', 0.8);
  }
  // Their own site: www.dana-merritt.dev
  for (const m of text.matchAll(/(?<![\p{L}\p{N}@._/-])(?:https?:\/\/)?(?:www\.)?([a-z][a-z-]{5,40})\.(?:[a-z]{2,}\.)?[a-z]{2,}(?:\/[^\s<>()"'`,;]*)?(?![\p{L}\p{N}@])/giu)) {
    if (sites.has(simple(m[1]!))) add(m.index, m.index + withoutEnd(m[0], /[.,:;!?]/).length, 'URL', 0.8);
  }
  // Their page on any site: example.com/fleet/drivers/dana-merritt
  for (const m of text.matchAll(/(?<![\p{L}\p{N}@._/-])(?:https?:\/\/|www\.)[^\s<>()"'`,;]{4,300}/giu)) {
    if (m[0].split(/[/?=&#]/).slice(1).some((part) => sites.has(simple(part)))) add(m.index, m.index + withoutEnd(m[0], /[.,:;!?]/).length, 'URL', 0.8);
  }
}

/** The last four digits of a card or an account that stands in the text: 'the one that ends in 4242' */
function tails(text: string, found: readonly Span[], add: Add) {
  for (const s of found) {
    const digits = s.type === 'CARD_NUMBER' || s.type === 'ACCOUNT_NUMBER' ? text.slice(s.start, s.end).replace(/\D/g, '') : '';
    if (digits.length < 8) continue;
    for (const m of text.matchAll(new RegExp(String.raw`(?<![\p{L}\p{N}.-])${digits.slice(-4)}(?![\p{L}\p{N}-])`, 'gu'))) add(m.index, m.index + 4, s.type, 0.7);
  }
}

const RELATIVE = /(?<!\p{L})(?:my|his|her|our|their|your) (?:late |ex-?|older |younger |elder |eldest |youngest |little |big |new |old |step|great-?|grand)*(?:partner|husband|wife|spouse|fianc[ée]e?|boyfriend|girlfriend|son|daughter|brother|sister|mother|father|mum|mom|dad|aunt|auntie|uncle|cousin|nephew|niece|(?:grand)?(?:son|daughter|mother|father|ma|pa)|boss|manager|colleague|friend|mate|neighbou?r|landlord|landlady|flatmate|roommate|housemate|doctor|gp|dentist|lawyer|solicitor|accountant|tutor|carer|nanny|assistant)(?:,| is| was| called| named|['’]s name is)? (\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?)(?![\p{L}\p{N}@])/gu;

/** 'the Hendersons', 'the Brown family', 'the Thompsons next door' */
const FAMILY = /(?<!\p{L})[Tt]he (\p{Lu}\p{Ll}[\p{L}'’-]+)(?= (?:family|household|next door|at (?:number|no\.?) \d|from (?:number|no\.?|next door)|kids|twins|brothers|sisters|boys|girls)(?!\p{L}))/gu;

/** 'my partner, Morgan Price', 'her brother Rui' */
function relatives(text: string, add: Add) {
  for (const m of text.matchAll(FAMILY)) if (!NOT_NAMES.has(m[1]!.toLowerCase())) add(m.index + 4, m.index + 4 + m[1]!.length, 'NAME', 0.6, ALSO_WORDS.has(m[1]!.toLowerCase()));
  for (const m of text.matchAll(RELATIVE)) {
    const words = m[1]!.split(' ');
    if (words.some((w) => NOT_NAMES.has(w.toLowerCase().replace(/['’]s$/, ''))) || (words.length === 1 && ALSO_WORDS.has(words[0]!.toLowerCase()))) continue;
    const start = m.index + m[0].length - m[1]!.length;
    add(start, start + m[1]!.replace(/['’]s$/, '').length, 'NAME', 0.6, words.length === 1 && ALSO_WORDS.has(words[0]!.toLowerCase()));
  }
}

const TO_SOMEBODY = /(?<=(?<![\p{L}\p{N}])(?:will|can|does|did|should|would|could|has|is|may|might|must|with|to|from|for|ask|asked|told|tell|cc|see|meet|met|saw|called|texted|emailed|thanks|thank|hi|hey|dear|hello|and|or) )\p{Lu}\p{Ll}+(?=['’]s(?!\p{L})|[,.!?;:)]|$| \p{Ll})/gu;

/** 'What will Will ask?': a name that is a word too, with a capital letter inside a sentence */
function firstWords(text: string, add: Add) {
  if (!usesCapitals(text)) return;
  for (const m of text.matchAll(TO_SOMEBODY)) if (FIRST_WORDS.has(m[0].toLowerCase())) add(m.index, m.index + m[0].length, 'NAME', 0.6, true);
}

const OFFICES = /^(?:info|support|sales|billing|accounts?|admin|office|hello|contact|help|helpdesk|team|service|services|payroll|careers?|jobs|press|media|news|newsletter|noreply|no-?reply|donotreply|marketing|finance|legal|events?|orders?|returns?|bookings?|reservations?|reception|enquiries|inquiries|feedback|security|privacy|webmaster|postmaster|mail|email|user|test|example|customer|customers|members?|membership|records?|transfer|studio|shop|store|staff|student|students|parents?|school|college|clinic|front|desk|home|house|the|and|data|web|site|dev|ops|tech|hr|it)$/i;

/** The name that an address of mail is made of: 'Manager D. Bouchard' beside d.bouchard@example.com */
function senders(text: string, found: readonly Span[], add: Add) {
  const parts = new Set<string>();
  for (const s of found) {
    if (s.type !== 'EMAIL') continue;
    const local = text.slice(s.start, s.end).split('@')[0]!;
    if (!/[._-]/.test(local)) continue;
    for (const w of local.split(/[^\p{L}]+/u)) if (w.length > 3 && !OFFICES.test(w) && !NOT_NAMES.has(w.toLowerCase()) && !ALSO_WORDS.has(w.toLowerCase())) parts.add(w.toLowerCase());
  }
  if (!parts.size) return;
  for (const m of text.matchAll(/(?<![\p{L}\p{N}@._/-])(?:\p{Lu}\. ?|\p{Lu}[\p{L}'’-]+ )?(\p{Lu}[\p{L}'’-]{3,})(?![\p{L}\p{N}@_/-])/gu)) {
    if (!parts.has(simple(m[1]!))) continue;
    const start = m.index + m[0].length - m[1]!.length;
    // The first name or the initial before it, unless that is a word of the sentence
    const first = m[0].slice(0, -m[1]!.length).trim();
    add(/^\p{Lu}\.$/u.test(first) || parts.has(simple(first)) ? m.index : start, start + m[1]!.length, 'NAME', 0.7);
  }
}

const CODE_AT_END = /(?:^|[ ,])(\d{4,6}|[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}|[A-Z]\d[A-Z] ?\d[A-Z]\d)$/;

/** The postal code of an address that stands in the text, on its own: 'payroll still had 5010' */
function codesOfAddresses(text: string, found: readonly Span[], add: Add) {
  const codes = new Set(found.map((s) => (s.type === 'ADDRESS' ? CODE_AT_END.exec(text.slice(s.start, s.end))?.[1] : undefined)));
  for (const code of codes) {
    if (!code || /^(?:19|20)\d\d$/.test(code)) continue;
    for (let i = text.indexOf(code); i >= 0; i = text.indexOf(code, i + 1)) {
      if (/[\p{L}\p{N}$€£¥.,-]/u.test(text[i - 1] ?? ' ') || /^(?:[\p{L}\p{N}-]|[.,]\d)/u.test(text.slice(i + code.length, i + code.length + 2))) continue;
      add(i, i + code.length, 'ZIPCODE', 0.7);
    }
  }
}
