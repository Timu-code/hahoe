/** What Hahoe says on screen, in the language of this build, browser and user (language.ts) */
import * as en from './en';
import * as ko from './ko';
import { languageOf, OFFERED, type Language } from './language';

export let LANGUAGE: Language = languageOf(null);

// OFFERED first: a build without English then leaves out its texts
const english = OFFERED && LANGUAGE === 'en';

export let SHARED = english ? en.SHARED : ko.SHARED;
export let PAGE = english ? en.PAGE : ko.PAGE;
export let PANEL = english ? en.PANEL : ko.PANEL;
export let SITE = english ? en.SITE : ko.SITE;
export let PROGRAM = english ? en.PROGRAM : ko.PROGRAM;
export let FILES = english ? en.FILES : ko.FILES;

/** The texts of one language, whichever the screens are in */
export const textsIn = (language: Language) => (OFFERED && language === 'en' ? en : ko);

let system: 'mac' | 'linux' | undefined;

/** The desktop program runs on another system than Windows, and names things as they are called there */
export function useSystem(on: 'mac' | 'linux'): void {
  system = on;
  const { PROGRAM: texts, PROGRAM_ON } = textsIn(LANGUAGE);
  PROGRAM = { ...texts, ...PROGRAM_ON[on] };
}

/**
 * Turns the texts to another language. Whoever reads one from here afterwards gets the new one, so a text is
 * read when it is shown and not kept in a constant of a module.
 */
export function setLanguage(language: Language): void {
  if (!OFFERED) return;
  LANGUAGE = language;
  ({ SHARED, PAGE, PANEL, SITE, PROGRAM, FILES } = textsIn(language));
  if (system) useSystem(system);
}

export { languageOf, OFFERED, pickLanguage, type Language } from './language';
