import type { Span } from '@hahoe/core';

/** What a number is about when a word like one of these stands right before it: an order, a parcel, a device, and nobody */
const THINGS =
  'order|orders|po|p\\.o\\.|purchase order|invoice|inv|quote|quotation|estimate|receipt|tracking|parcel|shipment|consignment|waybill|awb|package|item|product|sku|upc|ean|isbn|part|model|serial|s/n|sn|asset|meter|lot|batch|ticket|issue|bug|incident|request|req|job|jobs|build|run|commit|revision|rev|version|ver|v|release|firmware|port|line|page|chapter|section|clause|article|room|bay|gate|platform|table|seat|locker|unit price|total|subtotal|amount|balance|price|cost|qty|quantity|voucher|coupon|promo|discount|error|err|status|http|exit|return code|error code|event|sequence|seq|transaction|txn|payment id|charge id|flight|train|bus|route|form|docket|manifest|contract|tender|project|cost cent(?:re|er)|gl|ledger|barcode|imei|warranty|copy|handset|device|unit|printer|scanner|terminal|till|label|tag|envelope|stock code|repair ticket|work ?shop order|trace|span|session|request[ _-]?id|order[ _-]?id|product[ _-]?id|item[ _-]?id|ticket[ _-]?id|invoice[ _-]?id|job[ _-]?id|build[ _-]?id|trace[ _-]?id';
const BEFORE = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${THINGS})(?:s|['’]s)?(?!\p{L})["']?[ \t]{0,3}(?:(?:numbers?|num|nbr|no|nr|id|ref|reference|code|is|was)\b\.?|[:=#(*"'\x60]|[-–—](?=\s)){0,4}\s{0,3}["'\x60]?(?:(?!(?:for|to|on|of|in|at|from|by|with|and|or|the|as|my|our|his|her|their|call|ring|text)\s)[A-Za-z]{1,6}[-_/ ]?)?$`, 'iu');

/** The same with a few words between: 'the meter serial, which is WTR-890412', 'the ticket for the waiting room door is 008014' */
const FURTHER = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${THINGS})(?!\p{L})(?:,? (?:which|that|it)|(?: (?:number|no|code|id|ref))? (?:for|on|of|from) (?:the |our |my |this |that )?(?:[\p{L}'’-]+ ){1,4}?)[ ]?(?:is|was|says|reads|marked|=)[ ]{1,2}["'\x60]?$`, 'iu');

/** A word that says that the number is somebody's after all: 'the customer id for this shipment is 739146528' */
const SOMEBODYS =
  /(?<!\p{L})(?:(?:customer|client|employee|staff|member(?:ship)?|student|patient|policy|badge|payroll|driver'?s?|user|subscriber|account|acct|iban|nric|ssn|tfn|nino|nhs|passport|licen[cs]e|plate|vin|reg(?:istration)?|phone|tel(?:ephone)?|mobile|cell|fax|contact|call ?back|(?:call|ring|text)(?= (?:me|him|her|us|them)\b)|(?:direct|land|my|his|her) ?line|hotline|whatsapp|zip|post ?code|postal|card|visa|mastercard|amex)(?!\p{L}))[^\n.!?]*$/iu;

const NUMBERED = new Set(['PHONE', 'ACCOUNT_NUMBER', 'CARD_NUMBER', 'GENERIC_ID', 'NATIONAL_ID', 'PASSPORT', 'DRIVER_LICENSE', 'VEHICLE_NUMBER', 'SECRET', 'ZIPCODE', 'IP_ADDRESS', 'CVC']);

/** 'back gate code 4719': the number opens the thing and does not count it */
const OPENS = /(?<!\p{L})(?:door|gate|garage|locker|lock ?box|key ?box|room|building|entry|shed|lift|elevator|office|bay|unit|flat|safe|cabinet|box)(?: (?:door|gate|entry|access|key))? ?-?(?:pass)?(?:code|pin|combination|combo|key)\W{0,3}(?:(?:is|was|now)\W{1,2}){0,2}$/iu;

/** 'my pin for the gym locker is 2290': the code of the thing, not its number */
const CODE_FOR = /(?<!\p{L})(?:pin|pass ?code|code|combination|combo) (?:for|to|of|on) (?:the |my |our |his |her |their )?(?:[\p{L}'’-]+ ){0,2}[\p{L}'’-]+ (?:is|was)(?: now)? ["'\x60]?$/iu;

/** 'yard gate is H1wwfKRIx': too long for the number of a gate */
const OPENED = /(?<!\p{L})(?:door|gate|locker|lock|room|shed|garage|safe|bay) (?:is|was)(?: now)? $/iu;
/** Letters and digits at random. A commit has no letter after f. */
const RANDOM = /^(?=.*\d)(?=.*[g-z])[\w-]{16,}$/i;

/** Whether a word right before the number says that it is about a thing and nobody: 'order 772401', 'tracking 0061 4410 9030' */
export function aboutThing(text: string, s: Pick<Span, 'start' | 'type'>): boolean {
  if (!NUMBERED.has(s.type)) return false;
  const word = s.type === 'SECRET' ? /^\S*/.exec(text.slice(s.start, s.start + 80))![0].replace(/[.,;:!?)"'\x60]+$/, '') : '';
  const line = text.slice(Math.max(text.lastIndexOf('\n', s.start - 1) + 1, s.start - 50), s.start);
  if (s.type === 'SECRET' && (OPENS.test(line) || CODE_FOR.test(line) || RANDOM.test(word) || (word.length > 7 && /\p{L}/u.test(word) && OPENED.test(line)) || /^[a-z]{2,8}[_-]\w{16}/.test(text.slice(s.start, s.start + 30)))) return false;
  return (BEFORE.test(line) || FURTHER.test(line)) && !SOMEBODYS.test(line);
}
