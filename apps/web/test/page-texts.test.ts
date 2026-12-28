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

/** Every piece of text in a page with Korean in it, a Korean phone number or a score, and every link to a page that there is in English, as translatePage() looks them up */
function pieces(file: string): Set<string> {
  const html = readFileSync(new URL(file, import.meta.url), 'utf8')
    .split(/<!--[\s\S]*?-->/)
    .join('')
    .replaceAll('&nbsp;', '\u00a0')
    .replaceAll('&#8288;', '\u2060');
  const found = [...html.matchAll(/>([^<]+)</g), ...html.matchAll(/(?:content|data-empty|aria-label|title|placeholder|data-app-text|data-program-text|href)="([^"]*)"/g)];
  return new Set(found.map((m) => keyOfText(m[1]!)).filter((t) => /[가-힣]|^010-|^[\d.]+%$|\/docs\/|privacy\.html$/.test(t)));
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

  const { groups, name, hints } = ENGLISH_KINDS;
  const texts = [
    ...Object.values(en).flatMap((part) => Object.values(part).map((text) => (typeof text === 'function' ? String(text) : JSON.stringify(text)))),
    ...[PAGE_IN_ENGLISH, OPTIONS_IN_ENGLISH, WELCOME_IN_ENGLISH].flatMap((page) => Object.values(page)),
    ...groups.flatMap(([, types]) => types).map((type) => `${name(type)}: ${hints[type] ?? ''}`),
  ];

  it('has no Korean in it but the word for the choice of the language', () => {
    expect(texts.filter((text) => /\p{Script=Hangul}/u.test(text))).toEqual([JSON.stringify(en.SHARED.language)]);
    expect(en.SHARED.language).toBe('Language (언어)');
  });

  it('explains what only Korea has', () => {
    const without = (words: RegExp, what: RegExp) => texts.filter((text) => what.test(text) && !words.test(text));
    expect(without(/Hancom/, /HWP/)).toEqual([]);
    expect(without(/Korea/, /(resident|foreigner) registration/i)).toEqual([]);
    // Apps and browsers used in Korea give way to the ones the readers use, and so do the people and numbers of the examples
    expect(texts.filter((text) => /Kakao|Naver|Whale/i.test(text))).toEqual([]);
    expect(texts.filter((text) => /\b010-|\b(?:Kim|Lee|Park|Choi|Jung|Hong) \p{Lu}|Kookmin/u.test(text))).toEqual([]);
  });
});

describe('the privacy policy', () => {
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
  const [korean, english] = [read('../privacy.html'), read('../privacy.en.html')];
  /** What is read on the page */
  const text = (html: string) => html.slice(html.indexOf('<main>')).replace(/<[^>]*>/g, ' ').replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ');

  it('says the same in English: each part in its place, from the same day', () => {
    // Not the rows of the tables: in English there is a model that is downloaded, which only the builds with English have
    const parts = (html: string) => [...html.matchAll(/<(h[1-3]|li|dt)\b/g)].map((m) => m[1]);
    expect(parts(english)).toEqual(parts(korean));
    const [, year, month, day] = /시행일 (\d+)년 (\d+)월 (\d+)일/.exec(text(korean))!;
    const from = new Date(/Effective (\w+ \d+, \d+)/.exec(text(english))![1]!);
    expect([from.getFullYear(), from.getMonth() + 1, from.getDate()].map(String)).toEqual([year, month, day]);
    expect(text(english)).not.toMatch(/[가-힣]/);
  });

  it('calls buttons and settings by the names they have on the screens and in the menu of the installer', () => {
    const menu = read('../../../install.ps1');
    const said = (part: object) => Object.values(part).flatMap((all) => Object.values(all as object)).filter((t) => typeof t === 'string');
    const pages = [PAGE_IN_ENGLISH, OPTIONS_IN_ENGLISH, WELCOME_IN_ENGLISH];
    const names = (html: string) => [...new Set([...text(html).matchAll(/"([^"]+)"/g)].map((m) => m[1]!))];
    const missing = (html: string, known: string[]) => {
      const all = new Set(known.map((t) => keyOfText(t)));
      return names(html).filter((name) => !all.has(name));
    };
    expect(names(korean).length).toBeGreaterThan(8);
    expect(missing(korean, [...said(ko), ...pages.flatMap((page) => Object.keys(page)), ...[...menu.matchAll(/^  '(.+)' = '/gm)].map((m) => m[1]!)])).toEqual([]);
    expect(missing(english, [...said(en), ...pages.flatMap((page) => Object.values(page)), ...[...menu.matchAll(/' = '(.+)'$/gm)].map((m) => m[1]!)])).toEqual([]);
  });
});

it('is in Korean for a browser that asks for Korean before English', () => {
  expect(pickLanguage(['ko-KR', 'en-US'])).toBe('ko');
  expect(pickLanguage(['ja', 'ko', 'en'])).toBe('ko');
  expect(pickLanguage(['en-US', 'ko'])).toBe('en');
  expect(pickLanguage(['fr'])).toBe('en');
  expect(pickLanguage([])).toBe('en');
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

it.each([ko.PAGE.onChrome, ko.PAGE.onWindows, en.PAGE.onChrome, en.PAGE.onWindows])('has the values of a drawn conversation in its text, in their order', ({ text, values }) => {
  const places = values.map(([value]) => text.indexOf(value));
  expect(places).not.toContain(-1);
  expect(places).toEqual([...places].sort((a, b) => a - b));
});
