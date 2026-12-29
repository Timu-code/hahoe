/** Which language the screens are in: the one the user chose, or else the browser's */
export type Language = 'ko' | 'en';

/** Korean for a browser that asks for it before English, English for every other */
export function pickLanguage(languages: readonly string[]): Language {
  const first = languages.map((l) => l.toLowerCase().split('-')[0]).find((l) => l === 'ko' || l === 'en');
  return first === 'ko' ? 'ko' : 'en';
}

/** The language for what is stored as the user's choice. Anything but a language means the browser's. */
export function languageOf(choice: unknown): Language {
  return choice === 'ko' || choice === 'en' ? choice : pickLanguage(navigator.languages);
}
