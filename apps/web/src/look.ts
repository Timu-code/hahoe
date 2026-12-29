/**
 * Light or dark. public/theme.js picked the first one: what was chosen here before, or else what the system
 * shows. The button in the header turns to the other one, and the list in the settings has the system too.
 */
import { SHARED } from '@hahoe/texts';
import { fadeOver } from '@hahoe/ui/motion';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const KEY = 'hahoe-theme';

export function setUpLook(): void {
  const root = document.documentElement;
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  const button = byId<HTMLButtonElement>('theme');
  const list = byId<HTMLSelectElement>('look');

  /** The list says what was chosen. The tooltip of the button says where it goes, its pressed state where the page is. */
  const sync = () => {
    const dark = root.dataset.theme === 'dark';
    button.setAttribute('aria-pressed', String(dark));
    button.title = dark ? SHARED.toLight : SHARED.toDark;
    try {
      list.value = localStorage.getItem(KEY) ?? '';
    } catch {
      // Storage can be blocked: the list keeps what was chosen in it
    }
  };

  /** '' follows the system */
  const choose = (look: string) => {
    list.value = look;
    try {
      if (look) localStorage.setItem(KEY, look);
      else localStorage.removeItem(KEY);
    } catch {
      // Storage can be blocked; the choice then lasts until the page is closed
    }
    const next = look || (systemDark.matches ? 'dark' : 'light');
    if (next !== root.dataset.theme) fadeOver(() => (root.dataset.theme = next));
  };

  button.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    // Choosing what the system shows means following the system again
    choose((next === 'dark') === systemDark.matches ? '' : next);
  });
  list.addEventListener('change', () => choose(list.value));
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  // Chosen in another tab
  addEventListener('storage', sync);
  sync();
}
