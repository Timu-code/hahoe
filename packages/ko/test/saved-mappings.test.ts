import { readFileSync } from 'node:fs';
import { mask, MaskSession, restore, unlockMapping } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { ko } from '../src/index';

/**
 * Mappings as released versions saved them, made with the code of each version. They stand for what users
 * have, so they stay as they are whatever is written now. A form that changes gets a fixture of its own.
 */
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const ANSWER = '- [이름1]\n- [전화1]\n- [이메일1]\n- [주소1]\n- [비밀정보1]\n- [이름2]\n- [비공개1]';
/** What each placeholder of the answer stands for. 0.6.0 masked the address in part. */
const values = (address = '서울특별시 마포구 독막로 396') => ['홍길동', '010-1234-5678', 'gildong.hong@example.com', address, 'pa$$"w\\1!', '길동', '하회 🎭'];
const list = (items: string[]) => items.map((v) => `- ${v}`).join('\n');

describe('a mapping saved by an older version', () => {
  it.each([
    // An array of { tag, original, type }, which 0.5.1 to 0.5.4 kept
    ['0.5.4', values()],
    ['0.6.0', values('독막로 396')],
    ['0.7.0', values()],
  ])('opens from %s', (version, originals) => {
    const saved: unknown = JSON.parse(fixture(`mapping-${version}.json`));
    const session = MaskSession.fromMapping(ko, saved);
    expect(session.entries.map((e) => e.original)).toEqual(originals);
    expect(restore(ANSWER, session)).toMatchObject({ text: list(originals), unknown: [] });
    // It holds types, so what an English screen wrote restores as well
    expect(restore('[NAME1], [PHONE1]', session).text).toBe('홍길동, 010-1234-5678');
    // Kept over a restart as well (options.ts, store.ts), so that new values go on after these
    expect(session.numbers).toEqual({ NAME: 2, PHONE: 1, EMAIL: 1, ADDRESS: 1, SECRET: 1, CUSTOM: 1 });
    // The same value keeps its placeholder, and a new one gets the next number
    const text = '홍길동, 김하늘';
    const spans = ['홍길동', '김하늘'].map((v) => ({ start: text.indexOf(v), end: text.indexOf(v) + v.length, type: 'NAME', source: 'rule' as const, score: 1 }));
    expect(mask(text, spans, session).masked).toBe('[이름1], [이름3]');
    // Saved again, it is written as today and holds the same
    const again = MaskSession.fromMapping(ko, saved).toMapping();
    if (version !== '0.5.4') expect(again).toEqual(saved);
    expect(MaskSession.fromMapping(ko, again).entries).toEqual(MaskSession.fromMapping(ko, saved).entries);
  });

  it('opens from 0.7.0 with its made-up values', () => {
    const session = MaskSession.fromMapping(ko, JSON.parse(fixture('mapping-0.7.0.json')));
    session.standIns = true;
    const answer = '- 김도윤\n- 010-0000-1237\n- mail1@example.com\n- [주소1]\n- [비밀정보1]\n- 도윤\n- [비공개1]';
    expect(restore(answer, session)).toMatchObject({ text: list(values()), unknown: [] });
    expect(session.tagFor('홍길동', 'NAME')).toBe('김도윤');
  });

  it('opens from a file that 0.7.0 locked', async () => {
    const mapping: unknown = await unlockMapping(fixture('mapping-locked-0.7.0.json'), '하회 2026!');
    expect(mapping).toEqual(JSON.parse(fixture('mapping-0.7.0.json')));
    // As the screens take it in
    const session = new MaskSession(ko);
    expect(session.adopt(mapping)).toEqual({ added: 7, clashes: 0 });
    expect(restore(ANSWER, session).text).toBe(list(values()));
  });
});
