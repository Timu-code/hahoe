/**
 * The installed app on a phone: a small app bar, masking and restoring on two tabs at the bottom with
 * what to do now just above them, and the mapping, the settings and the page's notes on sheets that come
 * up from the bottom. The page in a browser tab keeps its one long layout.
 *
 * public/theme.js decides which before the first paint. Both use the same markup: this moves the shared
 * parts into the app's places once, at start.
 */
import { PAGE, SHARED } from '@hahoe/texts';
import { calm, SPRING } from '@hahoe/ui/motion';

export type Tab = 'mask' | 'restore';

export interface AppScreen {
  /** Shows the masking or the restoring tab */
  show(tab: Tab): void;
  /** Brings the buttons at the bottom and the mapping count up to date, once the page has set its own */
  sync(): void;
}

interface Hooks {
  /** Fixes the mapping behind the masked text, as copying it does */
  commit(): void;
  /** The masked text, to hand to another app */
  masked(): string;
  /** Sets which buttons show. It ends with sync(). */
  refresh(): void;
}

/** Whether this page is the installed app on a phone (public/theme.js) */
export const isAppScreen = () => document.documentElement.hasAttribute('data-app');

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Puts the app's wording in, where it differs: the app has no tab and no developer tools. The Windows program stays on when its window closes. */
export function useAppWording(program = false) {
  for (const el of document.querySelectorAll<HTMLElement>('[data-app-text], [data-program-text]')) {
    const text = (program && el.dataset.programText) || el.dataset.appText;
    if (text) el.textContent = text;
  }
}

/** A sheet opens over a dimmed page. A tap on the dim part, Escape or the back gesture closes it. */
export function setUpSheet(sheet: HTMLDialogElement, opener: HTMLElement) {
  opener.addEventListener('click', () => sheet.showModal());
  // A tap on the backdrop lands on the dialog itself, as does one on its padding: only one outside its box closes it
  sheet.addEventListener('click', (e) => {
    if (e.target !== sheet) return;
    const box = sheet.getBoundingClientRect();
    if (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right) sheet.close();
  });
  for (const close of sheet.querySelectorAll<HTMLButtonElement>('.sheet-close')) close.addEventListener('click', () => sheet.close());
}

export function setUpAppScreen(hooks: Hooks): AppScreen {
  useAppWording();

  const source = byId<HTMLTextAreaElement>('source');
  const answer = byId<HTMLTextAreaElement>('answer');
  const copyMasked = byId<HTMLButtonElement>('copy-masked');
  const openFile = byId<HTMLButtonElement>('open-file');
  const newAnswer = byId<HTMLButtonElement>('new-answer');
  const copyRestored = byId<HTMLButtonElement>('copy-restored');
  const pasteSource = byId<HTMLButtonElement>('paste-source');
  const pasteAnswer = byId<HTMLButtonElement>('paste-answer');
  const share = byId<HTMLButtonElement>('share-masked');
  const actions = byId('app-actions');
  const hint = byId('app-hint');
  const shelf = byId('shelf');
  const mappingCount = byId('mapping-count');
  const openMapping = byId<HTMLButtonElement>('open-mapping');

  // The wordmark names the app, as the first heading did on the page
  const wordmark = document.querySelector('.wordmark')!;
  wordmark.setAttribute('role', 'heading');
  wordmark.setAttribute('aria-level', '1');

  // The main buttons go down to the thumb, with the paste and share buttons
  pasteSource.before(openFile);
  share.after(copyMasked);
  pasteAnswer.before(newAnswer);
  pasteAnswer.after(copyRestored);
  byId('panel-mask').append(byId('example'));
  document.querySelector('.state')!.prepend(document.querySelector('.status-wrap')!);
  for (const button of [copyMasked, copyRestored]) button.textContent = button.getAttribute('aria-label');

  const mappingSheet = byId<HTMLDialogElement>('mapping-sheet');
  mappingSheet.append(document.querySelector('section.mapping')!);
  document.querySelector('.mapping-head')!.append(byId('reset'), byId('bring-back'));
  setUpSheet(mappingSheet, openMapping);

  // The settings open from the app bar, beside the mapping, and hold the theme
  openMapping.after(byId('open-settings'));
  byId('theme-label').after(byId('theme'));

  // The notes sheet, over the settings: what Hahoe does, what it promises, and the links
  const infoSheet = byId<HTMLDialogElement>('info-sheet');
  const intro = document.querySelector<HTMLElement>('.intro')!;
  intro.querySelector('h1')!.setAttribute('aria-level', '3');
  infoSheet.append(intro, document.querySelector('footer')!);
  setUpSheet(infoSheet, byId('open-info'));

  // The two tabs
  const tabs = { mask: byId<HTMLButtonElement>('tab-mask'), restore: byId<HTMLButtonElement>('tab-restore') };
  const panels = { mask: byId('panel-mask'), restore: byId('panel-restore') };
  let current: Tab = 'mask';
  for (const t of ['mask', 'restore'] as const) {
    panels[t].setAttribute('role', 'tabpanel');
    panels[t].setAttribute('aria-labelledby', tabs[t].id);
    tabs[t].addEventListener('click', () => show(t));
    // Arrow keys, Home and End move between the tabs, as in other tab lists
    tabs[t].addEventListener('keydown', (e) => {
      const next = { ArrowLeft: 'mask', ArrowRight: 'restore', Home: 'mask', End: 'restore' }[e.key] as Tab | undefined;
      if (!next) return;
      e.preventDefault();
      show(next);
      tabs[next].focus();
    });
  }

  function select(tab: Tab) {
    current = tab;
    for (const t of ['mask', 'restore'] as const) {
      tabs[t].setAttribute('aria-selected', String(t === tab));
      tabs[t].tabIndex = t === tab ? 0 : -1;
      panels[t].hidden = t !== tab;
    }
  }

  function show(tab: Tab) {
    const turned = tab !== current;
    if (turned) window.scrollTo(0, 0);
    select(tab);
    // Its panel comes from the side of the tab
    if (turned && !calm()) panels[tab].animate([{ transform: `translateX(${tab === 'mask' ? -40 : 40}px)`, opacity: 0 }, { transform: 'none' }], { duration: 450, easing: SPRING });
    say('');
  }

  // What to do now: paste while the box is empty, then copy (or share) what comes out of it
  const canPaste = typeof navigator.clipboard?.readText === 'function';
  const canShare = typeof navigator.share === 'function' && (navigator.canShare?.({ text: '[이름1]' }) ?? true);

  /** The page has already set its buttons for the step each panel is at; this keeps the current tab's */
  function sync() {
    const masking = current === 'mask';
    const paste = (box: HTMLTextAreaElement) => canPaste && box.value.trim() === '';
    pasteSource.hidden = !masking || !paste(source);
    pasteAnswer.hidden = masking || !paste(answer);
    share.hidden = !masking || copyMasked.hidden || !canShare;
    share.disabled = copyMasked.disabled;
    if (!masking) copyMasked.hidden = true;
    openFile.hidden = !masking || source.value.trim() !== '';
    if (masking) newAnswer.hidden = true;
    if (masking) copyRestored.hidden = true;
    const buttons = [openFile, pasteSource, copyMasked, share, pasteAnswer, newAnswer, copyRestored];
    actions.hidden = buttons.every((b) => b.hidden) && !hint.textContent;

    const n = shelf.childElementCount;
    mappingCount.textContent = String(n);
    mappingCount.hidden = n === 0;
    openMapping.setAttribute('aria-label', n ? PAGE.mappingOf(n) : SHARED.mapping);
  }

  /** A line over the buttons for a few seconds, read out as it shows */
  let hintTimer: ReturnType<typeof setTimeout> | undefined;
  function say(message: string) {
    clearTimeout(hintTimer);
    hint.textContent = message;
    if (message) hintTimer = setTimeout(() => say(''), 5000);
    hooks.refresh();
  }

  /** Puts the clipboard's text in a box, as typing it would. Where reading is not allowed, the box takes a paste by hand. */
  async function paste(box: HTMLTextAreaElement) {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        say(PAGE.clipboardEmpty);
        return;
      }
      box.value = text;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      say('');
    } catch {
      box.focus();
      say(PAGE.pasteByHand);
    }
  }
  pasteSource.addEventListener('click', () => void paste(source));
  pasteAnswer.addEventListener('click', () => void paste(answer));

  // Sharing hands the masked text to the app picked in the share sheet, such as an AI app
  share.addEventListener('click', async () => {
    const text = hooks.masked();
    hooks.commit();
    try {
      await navigator.share({ text });
    } catch (err) {
      if ((err as DOMException).name !== 'AbortError') say(PAGE.shareFailed);
    }
  });

  select('mask');
  return { show, sync };
}
