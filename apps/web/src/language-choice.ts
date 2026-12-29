/**
 * The language chosen in the settings of the page, the installed app and the Windows program. main.ts imports
 * this before everything else, so that every text is already in it. Only the choice is stored.
 */
import { languageOf, LANGUAGE, OFFERED, SHARED, textsIn, type Language } from '@hahoe/texts';
import { useLanguage } from '@hahoe/ui/language';
import { openSettingsAt } from './settings';

const KEY = 'hahoe-language';

function chosen(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // Storage can be blocked: the browser's language
  }
}

if (OFFERED) useLanguage(languageOf(chosen()));

/** Each language by its own name, for those who read no other */
const NAMES: Readonly<Record<Language, string>> = { ko: '한국어', en: 'English' };
/**
 * What the system asks for, and the languages. With a title of their own, if an empty one, or the tooltip of the
 * list in the header would lie over them.
 */
const choices = () => [['', SHARED.system], ...Object.entries(NAMES)].map(([code, name]) => Object.assign(new Option(name, code), { lang: code || LANGUAGE, title: '' }));

/**
 * Puts the choice into the settings, and a list of the languages into the header of the page. The page opens
 * again (reopen) in the new language, at once when nothing would be lost. The program does not ask to clear
 * anything: there it otherwise takes the next start.
 */
export function setUpLanguageChoice(desktop: boolean, wouldLose: () => boolean, reopen: () => void): void {
  if (!OFFERED) return;
  const row = Object.assign(document.createElement('div'), { className: 'line language-row' });
  const label = Object.assign(document.createElement('label'), { htmlFor: 'language', textContent: SHARED.language });
  const select = Object.assign(document.createElement('select'), { id: 'language' });
  select.setAttribute('aria-describedby', 'language-note');
  select.append(...choices());
  select.value = chosen() ?? '';
  const note = Object.assign(document.createElement('p'), { id: 'language-note', className: 'hint' });
  note.setAttribute('role', 'status');
  note.tabIndex = -1;
  const now = Object.assign(document.createElement('button'), { type: 'button', className: 'ghost', hidden: true });
  now.addEventListener('click', reopen);
  row.append(label, select, note, now);
  document.getElementById('look')!.parentElement!.before(row);

  /**
   * Keeps the choice and says whether the page opens again. If it does not, the row says what there is to know,
   * in the language asked for: whoever asks for it may not read the one on screen.
   */
  const change = (): boolean => {
    const next = languageOf(select.value);
    const said = textsIn(next);
    note.lang = now.lang = next;
    now.textContent = said.SHARED.languageNow;
    try {
      if (select.value) localStorage.setItem(KEY, select.value);
      else localStorage.removeItem(KEY);
    } catch {
      note.textContent = said.PAGE.languageNotKept;
      return false;
    }
    const changes = next !== LANGUAGE;
    if (changes && !wouldLose()) {
      reopen();
      return true;
    }
    note.textContent = !changes ? '' : desktop ? said.PROGRAM.languageLater : said.PAGE.languageLater;
    now.hidden = !changes || desktop;
    return false;
  };

  const inHeader = document.querySelector<HTMLSelectElement>('#page-language')!;
  inHeader.append(...choices());
  /** What the page is in, also while another language waits for the next time it opens */
  let shown = select.value;
  const follow = () => {
    if (languageOf(select.value) === LANGUAGE) shown = select.value;
    inHeader.value = shown;
  };
  follow();
  select.addEventListener('change', () => change() || follow());
  inHeader.title = SHARED.language;
  inHeader.setAttribute('aria-label', SHARED.language);
  inHeader.parentElement!.hidden = false;
  inHeader.addEventListener('change', () => {
    select.value = inHeader.value;
    if (change()) return;
    follow();
    if (inHeader.value === select.value) return;
    // The page holds a text: the settings ask before it is cleared. Closed, they give the focus back to the list.
    inHeader.focus();
    openSettingsAt('screen');
    note.focus();
  });
}
