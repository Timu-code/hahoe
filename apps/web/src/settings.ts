/**
 * The settings in parts, with a list of them. The page has the list beside the part that is open. The sheet of
 * the phone app and the window of the program are narrow, so there the list comes first, and a part takes its
 * place until the button beside its name goes back.
 */
import { SHARED } from '@hahoe/texts';
import { calm, SPRING } from '@hahoe/ui/motion';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ARROW = (d: string) =>
  `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>`;

let open: (part: string) => void = () => {};
/** Opens the settings at a part of them */
export function openSettingsAt(part: string): void {
  byId('open-settings').click();
  open(part);
}

/** `says` has the line under the name of each part: what is chosen there */
export function setUpSettings(slim: boolean, says: Readonly<Record<string, () => string>>): void {
  const box = byId('settings-parts');
  const list = box.querySelector('nav')!;
  const parts = [...box.querySelectorAll<HTMLElement>('section')].filter((part) => slim || !part.matches('.program-only'));
  box.classList.toggle('slim', slim);

  const buttons = new Map<HTMLElement, HTMLButtonElement>();
  const tell = () => {
    for (const [part, button] of buttons) button.querySelector('small')!.textContent = says[part.dataset.part!]!();
  };

  /** Shows one part, or in a narrow place none but the list */
  const show = (shown: HTMLElement | null, from = 0) => {
    for (const [part, button] of buttons) {
      part.hidden = part !== shown;
      if (!slim) button.setAttribute('aria-current', String(part === shown));
    }
    list.hidden = slim && shown !== null;
    // On a narrow page the list is one row, which is wider than the page in English
    if (!slim && shown) buttons.get(shown)!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    tell();
    if (from && !calm()) (shown ?? list).animate([{ opacity: 0, transform: `translateX(${from}px)` }, {}], { duration: 380, easing: SPRING });
  };

  const names = list.firstElementChild;
  for (const part of parts) {
    const heading = part.querySelector('h3')!;
    const button = Object.assign(document.createElement('button'), { type: 'button', className: part.className });
    button.append(Object.assign(document.createElement('span'), { textContent: heading.textContent }), document.createElement('small'));
    buttons.set(part, button);
    list.insertBefore(button, names);
    if (!slim) {
      button.addEventListener('click', () => show(part));
      continue;
    }
    button.insertAdjacentHTML('beforeend', ARROW('M7.5 4.5 13 10l-5.5 5.5'));
    const back = Object.assign(document.createElement('button'), { type: 'button', className: 'icon-button', title: SHARED.back, innerHTML: ARROW('M12.5 4.5 7 10l5.5 5.5') });
    back.setAttribute('aria-label', SHARED.back);
    heading.prepend(back);
    button.addEventListener('click', () => {
      show(part, 40);
      back.focus();
    });
    back.addEventListener('click', () => {
      show(null, -40);
      button.focus();
    });
  }

  // Whatever changes in here is done by the time its event gets up to the box
  for (const type of ['input', 'change', 'click']) box.addEventListener(type, tell);
  byId('open-settings').addEventListener('click', () => (slim ? show(null) : tell()));
  open = (name) => show(parts.find((part) => part.dataset.part === name)!);
  show(slim ? null : parts[0]!);
}
