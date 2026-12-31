import type { Detector, Span } from '@hahoe/core';
import { notPlaceholder } from './validators';

/**
 * What stands under the heads of a table, as pasted from a sheet: '이름⇥사번' over '홍길동⇥482913'. The rules in rules.json
 * read a value beside its label, and in a table only the first row is near it. Kinds that show by their form alone
 * (phone numbers, e-mail addresses) and those that the model reads (names, addresses) are not looked for here.
 */
const KINDS: readonly (readonly [type: string, head: RegExp, value: RegExp])[] = [
  ['GENERIC_ID', /^(?:회원|등록|환자|사원|직원|고객|수험|차트|학생|교번|교직원|조합원)번호$|^(?:사번|학번|군번|교번)$/, /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9-]{2,19}$/],
  ['BIRTHDATE', /^(?:생년월일|생일|출생일자?|생년월일\d자리)$/, /^(?:(?:19|20)?\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])|(?:19|20)?\d{2} ?[-./년] ?\d{1,2} ?[-./월] ?\d{1,2} ?[.일]?)$/],
  ['SECRET', /^(?:비밀번호|비번|패스워드|암호|임시비밀번호|초기비밀번호|현관비밀번호|공동현관비밀번호|password|pw)$/i, /^(?=.*[A-Za-z0-9])\S{4,64}$/],
  ['ACCOUNT_NUMBER', /^(?:계좌|계좌번호|입금계좌|급여계좌|환불계좌|은행계좌|계좌번호\(?-없이\)?)$/, /^(?=(?:\D*\d){9,16}\D*$)\d[\d .·‧・-]*\d$/],
  ['RRN', /^(?:주민등록번호|주민번호)$/, /^\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]) ?[.·‧・-]? ?[1-4]\d{6}$/],
  ['ALIEN_ID', /^(?:외국인등록번호|외국인번호)$/, /^\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]) ?[.·‧・-]? ?[5-8]\d{6}$/],
  ['PASSPORT', /^(?:여권|여권번호)$/, /^(?:[A-Z]{1,2}\d{7,8}|[A-Z]\d{3}[A-Z]\d{4})$/i],
  ['USER_ID', /^(?:아이디|로그인아이디|사용자아이디|회원아이디|계정|계정명|(?:로그인|사용자|회원)id)$/i, /^(?=.*[A-Za-z])@?[A-Za-z0-9][\w.-]{2,31}$/],
  ['ZIPCODE', /^우편번호$/, /^(?:\d{5}|\d{3}-\d{3})$/],
];
/** A head is short and holds no number of its own */
const HEAD = /^[\p{L}#*][\p{L}\p{N} _./()*#·-]{0,24}$/u;
const kindOf = (head: string) => KINDS.find(([, is]) => is.test(head.replace(/[\s*_]/g, '')));
const RULER = /^[\s|:=+-]+$/;
/** Heads and rows longer than this are text */
const MAX_LINE = 1000;

interface Cell {
  start: number;
  text: string;
}

/** The cells of a line. A mark in quotes parts nothing: "서울, 마포",04524 */
function cellsOf(line: string, at: number, mark: string): Cell[] {
  const out: Cell[] = [];
  let from = 0;
  let quoted = false;
  for (let i = 0; i <= line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    if (i < line.length && (quoted || line[i] !== mark)) continue;
    const raw = line.slice(from, i);
    const text = raw.replace(/^[\s"]+|[\s"]+$/g, '');
    out.push({ start: at + from + (text ? raw.indexOf(text) : 0), text });
    from = i + 1;
  }
  return out;
}

export function createColumnDetector(): Detector {
  return {
    name: 'ko-columns',
    source: 'rule',
    detect(text) {
      const out: Span[] = [];
      let start = 0;
      const lines = text.split('\n').map((raw) => {
        const line = { start, text: raw.replace(/\r$/, '') };
        start += raw.length + 1;
        return line;
      });
      for (let i = 0; i + 1 < lines.length; i++) {
        const head = lines[i]!;
        if (head.text.length > MAX_LINE) continue;
        for (const mark of ['\t', '|', ',', ';']) {
          if (!head.text.includes(mark)) continue;
          const heads = cellsOf(head.text, head.start, mark);
          if (!heads.every((h) => !h.text || HEAD.test(h.text))) continue;
          const kinds = heads.map((h) => kindOf(h.text));
          if (!kinds.some(Boolean)) continue;
          let next: typeof kinds = [];
          let n = i + 1;
          for (; n < lines.length; n++) {
            const line = lines[n]!;
            if (line.text.trim() && RULER.test(line.text)) continue;
            const cells = line.text.length > MAX_LINE ? [] : cellsOf(line.text, line.start, mark);
            // A row may leave out its last cells, or end with one mark more
            if (cells.length < 2 || cells.length > heads.length + 1) break;
            // The heads of a next table, or a row such as 여권,, in this one: from here on a cell may be of either
            if (cells.every((c) => !c.text || HEAD.test(c.text)) && cells.some((c) => kindOf(c.text))) next = cells.map((c) => kindOf(c.text));
            cells.forEach((c, at) => {
              const kind = [next[at], kinds[at]].find((k) => k?.[2].test(c.text));
              if (kind && notPlaceholder(c.text)) out.push({ start: c.start, end: c.start + c.text.length, type: kind[0], source: 'rule', score: 0.86 });
            });
          }
          i = n - 1;
          break;
        }
      }
      return out;
    },
  };
}
