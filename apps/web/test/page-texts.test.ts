import { readFileSync } from 'node:fs';
import { pickLanguage } from '@hahoe/texts';
import { ENGLISH_KINDS, KOREAN_KINDS } from '@hahoe/ko';
import { keyOfText } from '@hahoe/ui/language';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as en from '../../../packages/texts/src/en';
import * as ko from '../../../packages/texts/src/ko';
import { OPTIONS_IN_ENGLISH, WELCOME_IN_ENGLISH } from '../../extension/src/lib/pages.en';
import { PAGE_IN_ENGLISH } from '../src/page.en';

/** Stays Korean on an English screen: the name */
const KOREAN = ['하회', '[하회] Hahoe'];

/** Every piece of text in a page with Korean in it, as translatePage() looks it up */
function pieces(file: string): Set<string> {
  const html = readFileSync(new URL(file, import.meta.url), 'utf8')
    .split(/<!--[\s\S]*?-->/)
    .join('')
    .replaceAll('&nbsp;', '\u00a0')
    .replaceAll('&#8288;', '\u2060');
  const found = [...html.matchAll(/>([^<]+)</g), ...html.matchAll(/(?:content|aria-label|title|placeholder|data-(?:app|program|mac|linux)-text)="([^"]*)"/g)];
  return new Set(found.map((m) => keyOfText(m[1]!)).filter((t) => /[가-힣]/.test(t)));
}

describe('the pages in English', () => {
  it.each([
    ['../index.html', PAGE_IN_ENGLISH],
    ['../../extension/src/entrypoints/options/index.html', OPTIONS_IN_ENGLISH],
    ['../../extension/src/entrypoints/welcome/index.html', WELCOME_IN_ENGLISH],
  ])('has every text of %s and no other', (file, english) => {
    const korean = pieces(file);
    expect([...korean].filter((t) => !(t in english) && !KOREAN.includes(t))).toEqual([]);
    expect(Object.keys(english).filter((t) => !korean.has(t))).toEqual([]);
  });

  it('names every kind the options show', () => {
    const { groups, name, hints, partial } = KOREAN_KINDS;
    expect(groups.flatMap(([, types]) => types).filter((t) => ENGLISH_KINDS.name(t) === 'Private')).toEqual([]);
    expect(ENGLISH_KINDS.name('something new')).toBe('Private');
    expect(name('NAME')).toBe('이름');
    // English explains more: what only Korea has
    expect(Object.keys(ENGLISH_KINDS.hints)).toEqual(expect.arrayContaining(Object.keys(hints)));
    expect(Object.keys(ENGLISH_KINDS.partial).sort()).toEqual(Object.keys(partial).sort());
  });

  it('explains what only Korea has', () => {
    const { groups, name, hints } = ENGLISH_KINDS;
    const texts = [
      ...Object.values(en).flatMap((part) => Object.values(part).map((text) => (typeof text === 'function' ? String(text) : JSON.stringify(text)))),
      ...[PAGE_IN_ENGLISH, OPTIONS_IN_ENGLISH, WELCOME_IN_ENGLISH].flatMap((page) => Object.values(page)),
      ...groups.flatMap(([, types]) => types).map((type) => `${name(type)}: ${hints[type] ?? ''}`),
    ];
    const without = (words: RegExp, what: RegExp) => texts.filter((text) => what.test(text) && !words.test(text));
    expect(without(/Hancom/, /HWP/)).toEqual([]);
    expect(without(/Korea/, /(resident|foreigner) registration/i)).toEqual([]);
    // Apps and browsers used in Korea give way to the ones the readers use
    expect(texts.filter((text) => /Kakao|Naver|Whale/i.test(text))).toEqual([]);
  });
});

it('is in Korean for a browser that asks for Korean before English', () => {
  expect(pickLanguage(['ko-KR', 'en-US'])).toBe('ko');
  expect(pickLanguage(['ja', 'ko', 'en'])).toBe('ko');
  expect(pickLanguage(['en-US', 'ko'])).toBe('en');
  expect(pickLanguage(['fr'])).toBe('en');
  expect(pickLanguage([])).toBe('en');
});

it('gives the program the words of macOS and Linux, in either language', async () => {
  const windows = /Windows|윈도우|taskbar|작업 표시줄|PowerShell|Notepad|메모장|Excel/;
  for (const { PROGRAM, PROGRAM_ON } of [ko, en]) {
    for (const [on, notThere] of [['mac', new RegExp(`Ctrl|Alt\\b|PC\\b|${windows.source}`)], ['linux', windows]] as const) {
      const said = Object.entries({ ...PROGRAM, ...PROGRAM_ON[on] }).map(([key, text]) => [key, typeof text === 'function' ? (text as (...args: string[]) => string)('V', 'V') : text]);
      expect(said.filter(([, text]) => notThere.test(text!))).toEqual([]);
    }
  }
  vi.resetModules();
  const texts = await import('@hahoe/texts');
  texts.useSystem('mac');
  expect([texts.PROGRAM.plainPaste, texts.PROGRAM.notPasted]).toEqual([ko.PROGRAM_ON.mac.plainPaste, ko.PROGRAM.notPasted]);
  vi.resetModules();
});

describe('the chosen language', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  /** The texts as in a build with English, for a browser that asks for these languages */
  async function offered(...languages: string[]) {
    vi.resetModules();
    vi.stubGlobal('__HAHOE_ENGLISH__', true);
    vi.stubGlobal('navigator', { languages });
    return { texts: await import('@hahoe/texts'), page: await import('@hahoe/ui/language') };
  }

  it('comes before the browser’s, which anything else goes back to', async () => {
    const { texts } = await offered('ko-KR');
    expect(['en', 'ko', null, 'fr'].map(texts.languageOf)).toEqual(['en', 'ko', 'ko', 'ko']);
    expect((await offered('en-US')).texts.languageOf(null)).toBe('en');
  });

  it('turns the texts, the kinds and new placeholders, there and back', async () => {
    const { texts, page } = await offered('ko-KR');
    expect(texts.SHARED.cancel).toBe('취소');
    page.useLanguage('en');
    expect([texts.LANGUAGE, texts.SHARED.cancel, page.KINDS.name('NAME'), page.PACK.label('NAME')]).toEqual(['en', 'Cancel', 'Name', 'NAME']);
    page.useLanguage('ko');
    expect([texts.LANGUAGE, texts.SHARED.cancel, page.KINDS.name('NAME'), page.PACK.label('NAME')]).toEqual(['ko', '취소', '이름', '이름']);
  });

  it('keeps the words of the system', async () => {
    const { texts, page } = await offered('ko-KR');
    texts.useSystem('mac');
    page.useLanguage('en');
    expect([texts.PROGRAM.plainPaste, texts.PROGRAM.notPasted]).toEqual([en.PROGRAM_ON.mac.plainPaste, en.PROGRAM.notPasted]);
  });

  it('changes nothing in a build that offers Korean only', async () => {
    const texts = await import('@hahoe/texts');
    texts.setLanguage('en');
    expect([texts.languageOf('en'), texts.LANGUAGE, texts.SHARED.cancel]).toEqual(['ko', 'ko', '취소']);
  });
});

it.each([ko, en])('fills the example answer with values that are in the example', ({ PAGE }) => {
  for (const value of PAGE.exampleValues) expect(PAGE.example).toContain(value);
  expect(PAGE.exampleValues).toHaveLength(3);
});
