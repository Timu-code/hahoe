/**
 * A message typed on an AI site is checked for personal data before it goes out. Pastes and files are
 * masked as they come in, but what the user types reaches the site as it is.
 *
 * The text is checked a moment after each pause in typing, so when Enter or the send button comes the
 * answer is usually there already, and a clean message goes out with the event left to the site.
 * Otherwise the send is stopped. If the check is not done yet it is waited for, and a clean message is
 * sent again with the site's send button; should that fail, the next Enter goes through unchecked.
 * When personal data is found, the user picks: mask it and send, send it as it is, or edit it.
 *
 * Only a chat box with the site's send button close by counts as a place to send from: Enter in other
 * text boxes on the site, a settings dialog for one, may only start a new line.
 *
 * Only real key presses and clicks are checked. The page could make one up, but it already has the
 * text it would send; the ones this script makes to send again are left to the page that way too.
 * Enter while an input method is composing (Korean, for one) only ends the composition: it is left alone.
 */
import type { Span } from '@hahoe/core';
import { ask } from './messages';
import type { ModelState } from './panel';
import { editableFrom, insert, realTarget } from './paste';
import { confirmSend } from './preview';
import { dismiss, notify } from './toast';

/** How long after the last key press the text is checked */
const TYPING_PAUSE_MS = 400;
/** Longer texts are checked only when sent, so typing in them does not keep the model busy */
const MAX_TYPING_CHECK = 4000;

const CHECKING = '보내기 전에 개인정보를 확인하는 중입니다…';
const MASKING = '개인정보를 가리는 중입니다…';
const RULES_ONLY = '탐지 모델이 준비되기 전이라 규칙으로만 확인하고 보냈습니다. 이름·주소 등은 확인하지 못했습니다.';
const FAILED = '보내기 전에 확인하지 못해서 보내지 않았습니다. 한 번 더 보내면 확인하지 않고 보냅니다.';
const NOT_MASKED = '입력창의 글을 가린 글로 바꾸지 못해서 보내지 않았습니다. 글을 확인해 주세요.';

export interface SendCheckOptions {
  /** Whether to check now: the setting, Hahoe being on for this site, and this copy still running */
  readonly on: boolean;
  /** CSS selector of the site's send button (lib/sites.ts) */
  send: string;
}

interface Checked {
  text: string;
  spans: Span[];
  model: ModelState;
}

const textIn = (box: HTMLElement) =>
  (box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement ? box.value : box.innerText).trim();

/** Without the model a clean answer may still miss names and addresses, so it is checked again at sending */
const settled = (model: ModelState) => model !== 'loading';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));

/** How many levels up from a chat box its send button may be, and the other way round */
const NEAR = 8;
const BOXES = 'textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';

/** The element around `el`, out of a shadow root to its host */
const around = (el: Element): Element | null => el.parentElement ?? ((el.getRootNode() as ShadowRoot).host || null);

/** The send button close to a chat box, if it is a chat box */
function sendButtonNear(box: HTMLElement, selector: string): HTMLButtonElement | null {
  let el: Element | null = box;
  for (let i = 0; el && i < NEAR; i++, el = around(el)) {
    const button = el.querySelector<HTMLButtonElement>(selector);
    if (button) return button;
  }
  return null;
}

/** The chat box close to a send button */
function boxNear(button: Element): HTMLElement | null {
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
  /** The last text checked while typing, and what was found in it */
  let checked: Checked | null = null;
  let pause: ReturnType<typeof setTimeout> | undefined;
  /** A text that goes out unchecked: the user chose to send it as it is, or it could not be sent again */
  let cleared: string | null = null;
  /** A send being checked or asked about; another one waits for it */
  let busy = false;

  async function checkTyped(box: HTMLElement) {
    const text = textIn(box);
    if (!text || text.length > MAX_TYPING_CHECK || checked?.text === text) return;
    const r = await ask({ type: 'check', text, channel }).catch(() => null);
    if (r?.spans && textIn(box) === text) checked = { text, spans: r.spans, model: r.model };
  }

  window.addEventListener(
    'input',
    (e) => {
      const box = editableFrom(realTarget(e));
      if (!box || box instanceof HTMLInputElement) return;
      if (cleared !== null && textIn(box) !== cleared) cleared = null;
      if (!options.on || !sendButtonNear(box, options.send)) return;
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
      if (box && !(box instanceof HTMLInputElement) && sendButtonNear(box, options.send)) stop(e, box);
    },
    true,
  );

  window.addEventListener(
    'click',
    (e) => {
      const at = realTarget(e);
      const button = e.isTrusted && at instanceof Element ? at.closest(options.send) : null;
      if (!button || (button as HTMLButtonElement).disabled) return;
      // The box typed in last, if this is its button, or else the one by the button
      const box = composer?.isConnected && sendButtonNear(composer, options.send) === button ? composer : boxNear(button);
      if (box) stop(e, box);
    },
    true,
  );

  /** Let a clean message go, or stop the send and check it */
  function stop(e: Event, box: HTMLElement) {
    if (!options.on) return;
    const text = textIn(box);
    if (!text) return;
    if (text === cleared) {
      cleared = null;
      return;
    }
    const known = checked?.text === text && settled(checked.model) ? checked : null;
    if (known && known.spans.length === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!busy) void decide(box, text, known);
  }

  async function decide(box: HTMLElement, text: string, known: Checked | null) {
    busy = true;
    const slow = setTimeout(() => notify(CHECKING, 'info', 0, box), 300);
    try {
      let found = known;
      if (!found) {
        const r = await ask({ type: 'check', text });
        found = { text, spans: r.spans ?? [], model: r.model };
      }
      clearTimeout(slow);
      dismiss(CHECKING);
      // The user changed the text meanwhile and will send it again
      if (textIn(box) !== text) return;
      const rulesOnly = !settled(found.model);
      if (found.spans.length === 0) {
        cleared = text;
        await sendAgain(box);
        if (rulesOnly) notify(RULES_ONLY, 'warn', 10_000, box);
        return;
      }
      const choice = await confirmSend({
        text,
        marks: found.spans.map((s) => [s.start, s.end] as const),
        summary: `가리지 않은 개인정보 ${found.spans.length}곳이 있습니다.`,
        ...(rulesOnly && { warn: '탐지 모델 없이 규칙으로만 찾아서 이름·주소 등이 더 있을 수 있습니다.' }),
        anchor: box,
      });
      if (choice === 'edit' || textIn(box) !== text) {
        box.focus();
        return;
      }
      if (choice === 'send') {
        cleared = text;
        await sendAgain(box);
        return;
      }
      // Masking waits for the model, as a paste does
      const masking = setTimeout(() => notify(MASKING, 'info', 0, box), 300);
      const masked = await ask({ type: 'paste', text }).finally(() => {
        clearTimeout(masking);
        dismiss(MASKING);
      });
      await replaceText(box, masked.masked);
      await nextFrame();
      // Never send a value the user chose to mask: an editor may have left it beside the masked text
      const now = textIn(box);
      if (found.spans.some((s) => now.includes(text.slice(s.start, s.end)))) {
        notify(NOT_MASKED, 'error', 10_000, box);
        box.focus();
        return;
      }
      cleared = now;
      await sendAgain(box);
      if (masked.model !== 'ready' && masked.model !== 'off') {
        notify('탐지 모델 없이 규칙으로만 가려서 보냈습니다. 이름·주소 등이 남아 있을 수 있습니다.', 'warn', 10_000, box);
      }
    } catch (err) {
      clearTimeout(slow);
      console.error(err);
      cleared = text;
      notify(FAILED, 'error', 10_000, box);
    } finally {
      busy = false;
    }
  }

  /**
   * Send the message the way the user meant to, with the site's send button, or failing that with an
   * Enter of our own. Neither is a real event, so this script lets both through.
   */
  async function sendAgain(box: HTMLElement) {
    await nextFrame();
    const button = sendButtonNear(box, options.send);
    if (button && !button.disabled) {
      button.click();
      return;
    }
    box.focus();
    const enter = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true };
    box.dispatchEvent(new KeyboardEvent('keydown', enter));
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
