/**
 * The installed app on a phone: a small app bar, the masking and the restoring steps on two tabs at the
 * bottom, and the mapping, the options and the page's notes on sheets that come up from the bottom. The page in a browser tab keeps its one long layout.
 *
 * public/theme.js decides which before the first paint. Both use the same markup: this moves the shared
 * parts into the app's places once, at start.
 */

export type Tab = 'mask' | 'restore';

export interface AppScreen {
  /** Shows the masking or the restoring tab */
  show(tab: Tab): void;
  /** Brings the mapping count up to date */
  sync(): void;
}

/** Whether this page is the installed app on a phone (public/theme.js) */
export const isAppScreen = () => document.documentElement.hasAttribute('data-app');

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Puts the app's wording in, where it differs: the app has no tab and no developer tools */
function useAppWording() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-app-text]')) {
    el.textContent = el.dataset.appText!;
  }
}

/** A sheet opens over a dimmed page. A tap on the dim part, Escape or the back gesture closes it. */
function setUpSheet(sheet: HTMLDialogElement, opener: HTMLElement) {
  opener.addEventListener('click', () => sheet.showModal());
  // A tap on the backdrop lands on the dialog itself, as does one on its padding: only one outside its box closes it
  sheet.addEventListener('click', (e) => {
    if (e.target !== sheet) return;
    const box = sheet.getBoundingClientRect();
    if (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right) sheet.close();
  });
  for (const close of sheet.querySelectorAll<HTMLButtonElement>('.sheet-close')) close.addEventListener('click', () => sheet.close());
}

export function setUpAppScreen(): AppScreen {
  useAppWording();

  const mappingRows = document.querySelector('#mapping-table tbody')!;
  const mappingCount = byId('mapping-count');
  const openMapping = byId<HTMLButtonElement>('open-mapping');

  // The wordmark names the app, as the first heading did on the page
  const wordmark = document.querySelector('.wordmark')!;
  wordmark.setAttribute('role', 'heading');
  wordmark.setAttribute('aria-level', '1');

  // The mapping sheet: the mapping section, with a way to close it beside "새로 시작"
  const mappingSheet = byId<HTMLDialogElement>('mapping-sheet');
  const mapping = document.querySelector<HTMLElement>('section.mapping')!;
  const mappingHead = mapping.querySelector('.pane-head')!;
  const mappingButtons = document.createElement('div');
  mappingButtons.className = 'actions';
  const close = byId('settings-sheet').querySelector('.sheet-close')!.cloneNode(true) as HTMLButtonElement;
  // The sheet opens on its close button, not on the one that clears the mapping
  close.autofocus = true;
  mappingButtons.append(byId('reset'), close);
  mappingHead.append(mappingButtons);
  mappingSheet.append(mapping);
  setUpSheet(mappingSheet, openMapping);

  // The settings sheet: the options that sat under the source text, the theme, and the way to the notes
  const options = document.querySelector('details.options')!;
  byId('settings-options').append(...[...options.children].filter((c) => c.tagName !== 'SUMMARY'));
  options.remove();
  byId('theme-label').after(byId('theme'));
  const settingsSheet = byId<HTMLDialogElement>('settings-sheet');
  setUpSheet(settingsSheet, byId('open-settings'));

  // The notes sheet, over the settings: what Hahoe does, what it promises, and the links. A link opens
  // outside the app, so the mapping in memory stays.
  const infoSheet = byId<HTMLDialogElement>('info-sheet');
  const hero = document.querySelector<HTMLElement>('.hero')!;
  hero.querySelector('h1')!.setAttribute('aria-level', '3');
  const footer = document.querySelector('footer')!;
  infoSheet.append(hero, footer);
  for (const a of footer.querySelectorAll('a')) {
    a.target = '_blank';
    a.rel = 'noopener';
  }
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

  function show(tab: Tab) {
    if (tab !== current) window.scrollTo(0, 0);
    current = tab;
    for (const t of ['mask', 'restore'] as const) {
      tabs[t].setAttribute('aria-selected', String(t === tab));
      tabs[t].tabIndex = t === tab ? 0 : -1;
      panels[t].hidden = t !== tab;
    }
  }

  function sync() {
    const n = mappingRows.childElementCount;
    mappingCount.textContent = String(n);
    mappingCount.hidden = n === 0;
    openMapping.setAttribute('aria-label', n ? `대응표, ${n}개` : '대응표');
  }

  show('mask');
  return { show, sync };
}
