/**
 * Partial masking (#59): the start of a value that stays visible when the user masks only the rest.
 * An address keeps its province and its city, county or district; a birth date keeps its year.
 */

/** Provinces and metropolitan cities as people write them without 특별시, 도 and the like */
const SHORT_AREAS = new Set(['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주']);
/** A province, city, county or district: the words an address names before its town or road */
const AREA = /^[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)$/u;
/** At most a province, a city and one of its districts (경기도 성남시 분당구) */
const MAX_AREAS = 3;

/** The province and city, county or district at the start of an address, with the space after them */
export function addressVisible(value: string): number {
  let end = 0;
  let areas = 0;
  for (const m of value.matchAll(/(\S+)\s*/gu)) {
    if (m.index !== end || areas === MAX_AREAS) break;
    if (!SHORT_AREAS.has(m[1]!) && !AREA.test(m[1]!)) break;
    end += m[0].length;
    areas++;
  }
  return end;
}

/** A year at the start of a birth date: 1990년, 1990 년, 90년, 1990. 1990- 1990/ */
const YEAR = /^(?:(?:19|20)?\d{2}\s?년\s*|(?:19|20)\d{2}[.\-/]\s?)(?=\d)/u;

/** The year at the start of a birth date, when the month or day follows it */
export function birthDateVisible(value: string): number {
  return YEAR.exec(value)?.[0].length ?? 0;
}

export function visiblePart(type: string, value: string): number {
  if (type === 'ADDRESS') return addressVisible(value);
  if (type === 'BIRTHDATE') return birthDateVisible(value);
  return 0;
}

/** Types that can be masked in part, with what their box in the options says */
export const PARTIAL_LABELS: Readonly<Record<string, string>> = {
  ADDRESS: '주소는 시·군·구까지 남기기',
  BIRTHDATE: '생년월일은 태어난 해 남기기',
};

export const PARTIAL_TYPES: readonly string[] = Object.keys(PARTIAL_LABELS);

/** Under each box: what the AI then sees */
export const PARTIAL_HINTS: Readonly<Record<string, string>> = {
  ADDRESS: '시·군·구는 AI에게 그대로 보입니다. 예:\u00a0서울\u00a0마포구\u00a0[주소1]',
  BIRTHDATE: '태어난 해는 AI에게 그대로 보입니다. 예:\u00a01990년\u00a0[생년월일1]',
};
