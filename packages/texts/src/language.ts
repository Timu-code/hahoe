/**
 * Which language the screens are in: the one the user chose, or else the browser's. English is written but
 * not offered yet: only a build with HAHOE_ENGLISH=1 has the choice, and every other build is Korean.
 */
export type Language = 'ko' | 'en';

/** Set by the builds of the web page and the extension. Not there in Node, where the tests are Korean. */
declare const __HAHOE_ENGLISH__: boolean;

/** Whether this build has more than Korean */
export const OFFERED = typeof __HAHOE_ENGLISH__ !== 'undefined' && __HAHOE_ENGLISH__;

/** Korean for a browser that asks for it before English, English for every other */
export function pickLanguage(languages: readonly string[]): Language {
  const first = languages.map((l) => l.toLowerCase().split('-')[0]).find((l) => l === 'ko' || l === 'en');
  return first === 'ko' ? 'ko' : 'en';
}

/** The language for what is stored as the user's choice. Anything but a language means the browser's. */
export function languageOf(choice: unknown): Language {
  if (!OFFERED) return 'ko';
  return choice === 'ko' || choice === 'en' ? choice : pickLanguage(navigator.languages);
}
