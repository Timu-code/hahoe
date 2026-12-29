/**
 * A message typed on an AI site is checked for personal data before it goes out. Pastes and files are
 * masked as they come in, but what the user types reaches the site as it is.
 *
 * The text is checked a moment after each pause in typing, so when Enter or the send button comes the
 * answer is usually there already, and a clean message goes out with the event left to the site.
 * Otherwise the send is stopped. If the check is not done yet it is waited for, and a clean message is
 * sent again with the site's send button; should that fail, the next Enter goes through unchecked.
 * When personal data is found, the user picks: mask it and send, send it as it is, or edit it.
 * When the check itself fails or gives no answer in time, nothing goes out until the user has it tried again or
 * picks to send it as it is.
 *
 * Only a chat box with the site's send button close by counts as a place to send from: Enter in other
 * text boxes on the site, a settings dialog for one, may only start a new line. A message sent before
 * that is edited and sent again goes out from a place of its own, which is checked the same way.
 *
 * Only real key presses and clicks are checked. The page could make one up, but it already has the
 * text it would send; the ones this script makes to send again are left to the page that way too.
 * Enter while an input method is composing (Korean, for one) only ends the composition: it is left alone.
 */
import { leftBehind, type Span } from '@hahoe/core';
import { SITE } from '@hahoe/texts';
import type { ModelState } from '@hahoe/ui/models';
import { ask, waitsForDownload } from './messages';
import { editableFrom, insert, realTarget } from './paste';
import { closePreview, confirmSend, confirmUnchecked } from './preview';
import type { EditPlace } from './sites';
import { onSettingsChange } from './store';
import { dismiss, notify } from './toast';

/** How long after the last key press the text is checked */
const TYPING_PAUSE_MS = 400;
/** Longer texts are checked only when sent, so typing in them does not keep the model busy */
const MAX_TYPING_CHECK = 4000;

export interface SendCheckOptions {
  /** Whether to check now: the setting, Hahoe being on for this site, and this copy still running */
  readonly on: boolean;
  /** CSS selector of the site's send button (lib/sites.ts) */
  send: string;
  /** Where the site edits a message already sent */
  edit: EditPlace;
  /** Called once a message was masked, which may have added to the mapping */
  masked(): void;
}

interface Send {
  box: HTMLElement;
  text: string;
  /** The chat box the user was in then */
  entered: HTMLElement | null;
  /** Other boxes of the same send button that hold a text. Which of them the site sends is not known. */
  others: HTMLElement[];
}

interface Checked {
  text: string;
  spans: Span[];
  model: ModelState;
}

/** With every run of white space as one space: editors write line ends and spaces their own way */
const spaced = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Whether the chat box is gone or no longer holds the text being sent, or the user went to another one */
type MovedOn = (text?: string) => boolean;

const textIn = (box: HTMLElement) =>
  (box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement ? box.value : box.innerText).trim();

/**
 * Without the model a clean answer may still miss names and addresses, so it is checked again at sending,
 * and the user is asked first. Not if they turned the model off themselves.
 */
const settled = (model: ModelState) => model === 'ready' || model === 'off';

/** Nothing was found, but only the rules have looked */
class NamesNotChecked extends Error {}

/** A check or masking with no answer by then counts as failed. One thread takes about 0.5 ms a character, so 2 ms leaves room. */
const limit = (text: string, start: number) => start + text.length * 2;
const CHECK_START = 10_000;
/** Masking also waits for the model to load, and so does the check of a message being sent */
const MASK_START = 30_000;

/** The answer, or an error when it does not come in time. One that comes later is not used. */
function within<T>(ms: number, answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('No answer in time')), ms)));
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));

/** How many levels up from a chat box its send button may be, and the other way round */
const NEAR = 8;
const BOXES = 'textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';

/** The element around `el`, out of a shadow root to its host */
const around = (el: Element): Element | null => el.parentElement ?? ((el.getRootNode() as ShadowRoot).host || null);

/** The send button of a box a message is written or edited in. Null for any other text box. */
function sendButtonOf(box: HTMLElement, { send, edit }: SendCheckOptions): HTMLButtonElement | null {
  const area = box.closest(edit.area);
  if (area) return area.querySelector<HTMLButtonElement>(edit.send);
  let el: Element | null = box;
  for (let i = 0; el && i < NEAR; i++, el = around(el)) {
    const button = el.querySelector<HTMLButtonElement>(send);
    if (button) return button;
  }
  return null;
}

/** The box that goes with a send button */
function boxOf(button: Element, { edit }: SendCheckOptions): HTMLElement | null {
  const area = button.closest(edit.area);
  if (area) return editableFrom(area.querySelector(BOXES));
  let el: Element | null = around(button);
  for (let i = 0; el && i < NEAR; i++, el = around(el)) {
    const box = editableFrom(el.querySelector(BOXES));
    if (box && !(box instanceof HTMLInputElement)) return box;
  }
  return null;
}

/** Check messages on this page before they are sent. */
export function checkSends(options: SendCheckOptions): void {
  /** Checks made while typing share a channel, so a newer text cancels the scan of an older one */
  const channel = crypto.randomUUID();
  /** The chat box typed in last */
  let composer: HTMLElement | null = null;
  /** The chat box the user went to last, with or without typing: the site may send from that one */
  let entered: HTMLElement | null = null;
  /** The last text checked while typing, and what was found in it */
  let checked: Checked | null = null;
  let pause: ReturnType<typeof setTimeout> | undefined;
  /** Counts changes to the settings, after which a text checked before is checked anew */
  let settings = 0;
  /** A text that goes out of its box unchecked: the user chose to send it as it is, or it could not be sent again */
  let cleared: { box: HTMLElement; text: string } | null = null;
  /** The send being checked or asked about */
  let busy: Send | null = null;
  /** Whether the user is being asked about it */
  let asking = false;
  /** Another send meanwhile, which is checked next */
  let next: Send | null = null;

  const forget = () => {
    settings++;
    checked = null;
  };
  onSettingsChange(forget);
  // The words always masked may be kept in memory only, where this script hears of no change. To change them the
  // user leaves the page, so a text checked before that is checked again.
  window.addEventListener('focus', (e) => e.target === window && forget(), true);

  async function checkTyped(box: HTMLElement) {
    const text = textIn(box);
    if (!text || text.length > MAX_TYPING_CHECK || checked?.text === text) return;
    const then = settings;
    const r = await ask({ type: 'check', text, channel }).catch(() => null);
    if (r?.spans && then === settings && textIn(box) === text) checked = { text, spans: r.spans, model: r.model };
  }

  window.addEventListener(
    'focusin',
    (e) => {
      const box = editableFrom(realTarget(e));
      if (box && !(box instanceof HTMLInputElement) && sendButtonOf(box, options)) entered = box;
    },
    true,
  );

  window.addEventListener(
    'input',
    (e) => {
      const box = editableFrom(realTarget(e));
      if (!box || box instanceof HTMLInputElement) return;
      if (cleared && (box !== cleared.box || textIn(box) !== cleared.text)) cleared = null;
      // The question is about a text that is no longer there, and the next Enter is meant for the new one
      if (asking && box === busy?.box && textIn(box) !== busy.text) closePreview();
      if (!options.on || !sendButtonOf(box, options)) return;
      composer = box;
      clearTimeout(pause);
      pause = setTimeout(() => void checkTyped(box), TYPING_PAUSE_MS);
    },
    true,
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.isTrusted || e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
      const box = editableFrom(realTarget(e));
      if (!box || box instanceof HTMLInputElement || !sendButtonOf(box, options)) return;
      if (options.edit.enterBreaks && !e.ctrlKey && !e.metaKey && box.closest(options.edit.area)) return;
      stop(e, box);
    },
    true,
  );

  window.addEventListener(
    'click',
    (e) => {
      const at = realTarget(e);
      if (!e.isTrusted || !(at instanceof Element)) return;
      const button = at.closest(at.closest(options.edit.area) ? options.edit.send : options.send);
      if (!button || (button as HTMLButtonElement).disabled) return;
      // The box the user was in or typed in last, if this is its button, or else the one by the button. An empty one
      // is passed over: the site may still send what is in another.
      const own = [entered, composer].filter((b) => b?.isConnected && sendButtonOf(b, options) === button);
      const [box, ...others] = new Set([...own, boxOf(button, options)].filter((b) => b && textIn(b)) as HTMLElement[]);
      if (box) stop(e, box, others);
    },
    true,
  );

  /** Let a clean message go, or stop the send and check it */
  function stop(e: Event, box: HTMLElement, others: HTMLElement[] = []) {
    if (!options.on) return;
    const text = textIn(box);
    if (!text) return;
    if (cleared && box === cleared.box && text === cleared.text) {
      cleared = null;
      return;
    }
    const known = checked?.text === text && settled(checked.model) ? checked : null;
    if (known && known.spans.length === 0 && others.length === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const send = { box, text, entered, others };
    if (!busy) void decide(send, known);
    else if (box !== busy.box || text !== busy.text) {
      next = send;
      notify(SITE.checkingAgain, 'info', 0, box);
    }
  }

  async function decide(send: Send, known: Checked | null) {
    busy = send;
    const { box, text, entered: from, others } = send;
    try {
      // The other boxes first: their texts may go out with this one
      for (const other of others) if (!(await settle(other, textIn(other), null, [from, box, ...others], false))) return;
      await settle(box, text, known, [from, box, ...others], true);
    } finally {
      busy = null;
      const then = next;
      next = null;
      dismiss(SITE.checkingAgain);
      // Unless the user typed on after it, went on to another box, or turned the check off
      const stands = then && options.on && then.box.isConnected && textIn(then.box) === then.text && then.entered === entered;
      if (stands) void decide(then, null);
    }
  }

  /**
   * Check the text of one box and do what the user picks. The answer is whether the send may go on; the box it was made
   * in is the last, and its text is sent.
   */
  async function settle(box: HTMLElement, text: string, known: Checked | null, stayed: readonly (HTMLElement | null)[], last: boolean): Promise<boolean> {
    // The user changed the text meanwhile, or went on to another box, and will send it again
    const movedOn: MovedOn = (now = text) => !box.isConnected || textIn(box) !== now || !stayed.includes(entered);
    for (let found = known; ; found = null) {
      let why = SITE.notSentYet;
      try {
        return await checkAndSend(box, text, found, movedOn, last);
      } catch (err) {
        if (err instanceof NamesNotChecked) why = SITE.namesNotChecked;
        else console.error(err);
      }
      if (movedOn()) return false;
      const choice = await asked(confirmUnchecked(text, why, box));
      if (choice === 'edit') next = null;
      if (movedOn()) return false;
      if (choice === 'edit') {
        box.focus();
        return false;
      }
      if (choice === 'send') return !last || sendAgain(box, text, movedOn);
    }
  }

  async function asked<T>(question: Promise<T>): Promise<T> {
    asking = true;
    try {
      return await question;
    } finally {
      asking = false;
    }
  }

  /** Check a stopped message and do what the user picks. Throws if it could not be checked in full or masked. */
  async function checkAndSend(box: HTMLElement, text: string, known: Checked | null, movedOn: MovedOn, last: boolean): Promise<boolean> {
    let found = known;
    if (!found) {
      const download = await within(CHECK_START, waitsForDownload(text));
      const doing = download ? SITE.downloadingModel : SITE.checking;
      // Not over the notice that a changed text is checked next
      const slow = setTimeout(() => next || notify(doing, 'info', 0, box), 300);
      // The check comes after the wait for the download, with the time it always has
      const r = await within(limit(text, download ? MASK_START + CHECK_START : MASK_START), ask({ type: 'check', text, send: true })).finally(() => {
        clearTimeout(slow);
        dismiss(doing);
      });
      found = { text, spans: r.spans ?? [], model: r.model };
    }
    if (movedOn()) return false;
    const rulesOnly = !settled(found.model);
    if (found.spans.length === 0) {
      if (rulesOnly) throw new NamesNotChecked();
      return !last || sendAgain(box, text, movedOn);
    }
    const question = confirmSend({
      text,
      marks: found.spans.map((s) => [s.start, s.end] as const),
      summary: SITE.unmasked(found.spans.length),
      ...(rulesOnly && { warn: SITE.maybeMore }),
      anchor: box,
    });
    const choice = await asked(question);
    if (choice === 'edit') next = null;
    if (movedOn()) return false;
    if (choice === 'edit') {
      box.focus();
      return false;
    }
    if (choice === 'send') {
      return !last || sendAgain(box, text, movedOn);
    }
    // Masking waits for the model, as a paste does
    const doing = (await within(CHECK_START, waitsForDownload(text))) ? SITE.downloadingModel : SITE.masking;
    const masking = setTimeout(() => notify(doing, 'info', 0, box), 300);
    const ms = limit(text, MASK_START);
    const masked = await within(ms, ask({ type: 'paste', text, until: Date.now() + ms }).finally(options.masked)).finally(() => {
      clearTimeout(masking);
      dismiss(doing);
    });
    if (movedOn()) return false;
    await replaceText(box, masked.masked);
    await nextFrame();
    // Never send a value the user chose to mask: an editor may have left it beside the masked text
    const now = textIn(box);
    if (movedOn(now)) return false;
    if (leftBehind(now, text, found.spans, masked.spans.map((s) => s.tag))) {
      notify(SITE.notReplaced, 'error', 10_000, box);
      box.focus();
      return false;
    }
    // Typed while the text was being replaced: it has not been checked yet, so it is before it goes
    if (spaced(now) !== spaced(masked.masked)) {
      next = { box, text: now, entered, others: [] };
      return false;
    }
    if (!last) return true;
    const gone = await sendAgain(box, now, movedOn);
    if (gone && masked.model !== 'ready' && masked.model !== 'off') {
      notify(SITE.maskedByRulesSent, 'warn', 10_000, box);
    }
    return gone;
  }

  /**
   * Send the message the way the user meant to, with the site's send button, or failing that with an
   * Enter of our own. Neither is a real event, so this script lets both through. Only `text` goes out:
   * if something else would by now, nothing is sent and the answer is false.
   */
  async function sendAgain(box: HTMLElement, text: string, movedOn: MovedOn): Promise<boolean> {
    await nextFrame();
    if (movedOn(text)) return false;
    cleared = { box, text };
    const button = sendButtonOf(box, options);
    if (button && !button.disabled) {
      button.click();
      return true;
    }
    box.focus();
    const enter = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true };
    box.dispatchEvent(new KeyboardEvent('keydown', enter));
    return true;
  }
}

/** Replace everything in the chat box with `text`, as a paste over all of it would */
async function replaceText(box: HTMLElement, text: string) {
  box.focus();
  if (box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement) box.select();
  else getSelection()?.selectAllChildren(box);
  // ProseMirror (ChatGPT, Claude) takes the selection on selectionchange, a moment later. A paste before
  // then goes where the caret was, beside the text it should replace.
  await nextFrame();
  insert(box, box, text);
}
