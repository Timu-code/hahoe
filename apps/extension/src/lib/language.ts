/**
 * The language chosen in the settings, for every part of the extension. It is in chrome.storage.local, which
 * the AI sites' scripts and the background script can read too.
 */
import { LANGUAGE, languageOf, OFFERED } from '@hahoe/texts';
import { browser } from 'wxt/browser';
import { useLanguage } from '../../../web/src/language';

const KEY = 'language';

/** The stored choice: a language, or '' for the browser's */
const stored = async () => String((await browser.storage.local.get(KEY))[KEY] ?? '');
export const setLanguageChoice = (choice: string) => (choice ? browser.storage.local.set({ [KEY]: choice }) : browser.storage.local.remove(KEY));

function onLanguageChange(cb: (choice: string) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) cb(String(changes[KEY].newValue ?? ''));
  });
}

/** Call back with the choice, now and whenever it changes, from this page or another one */
export function watchLanguageChoice(cb: (choice: string) => void): void {
  if (!OFFERED) return;
  void stored().then(cb);
  onLanguageChange(cb);
}

/** Once this is done, texts and placeholders are in the chosen language */
export const languageReady: Promise<void> = OFFERED ? stored().then((choice) => useLanguage(languageOf(choice)), () => {}) : Promise.resolve();

/** For the scripts without a page of their own: what they say next is in the new language */
export function followLanguage(changed = () => {}): void {
  if (!OFFERED) return;
  onLanguageChange((choice) => {
    useLanguage(languageOf(choice));
    changed();
  });
}

/** For the pages: they open again in the new language, unless that would lose what was typed there */
export function reopenInLanguage(wouldLose: () => boolean = () => false): void {
  if (!OFFERED) return;
  onLanguageChange((choice) => {
    if (languageOf(choice) !== LANGUAGE && !wouldLose()) location.reload();
  });
}
