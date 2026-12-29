/** What Hahoe says on screen, in the language of the browser and the user (language.ts) */
import * as en from './en';
import * as ko from './ko';
import { languageOf, type Language } from './language';

export let LANGUAGE: Language = languageOf(null);

const english = LANGUAGE === 'en';

export let SHARED = english ? en.SHARED : ko.SHARED;
export let PAGE = english ? en.PAGE : ko.PAGE;
export let PANEL = english ? en.PANEL : ko.PANEL;
export let SITE = english ? en.SITE : ko.SITE;
export let PROGRAM = english ? en.PROGRAM : ko.PROGRAM;
export let FILES = english ? en.FILES : ko.FILES;

/** The texts of one language, whichever the screens are in */
export const textsIn = (language: Language) => (language === 'en' ? en : ko);

/**
 * Turns the texts to another language. Whoever reads one from here afterwards gets the new one, so a text is
 * read when it is shown and not kept in a constant of a module.
 */
export function setLanguage(language: Language): void {
  LANGUAGE = language;
  ({ SHARED, PAGE, PANEL, SITE, PROGRAM, FILES } = textsIn(language));
}

export { languageOf, pickLanguage, type Language } from './language';
