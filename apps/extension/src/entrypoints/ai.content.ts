/**
 * Paste masking and copy restoring on AI chat sites (lib/sites.ts).
 * A paste into the chat box is stopped before the page sees it, masked by the extension, and put back
 * as masked text. If masking fails, nothing is pasted: the original text never reaches the page.
 * Text copied from the page (selected and copied, or put on the clipboard by the site's copy button)
 * is restored and written to the clipboard again. The restored text never goes into the page.
 *
 * This only holds when the script starts before the page's own scripts, which register paste
 * listeners of their own (ChatGPT has one on window). Chrome starts it that way in pages loaded after
 * the extension was installed. In a tab that was already open, the background script adds it late
 * (coverOpenTabs), and it then blocks pastes and asks for the tab to be reloaded.
 */
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { placeholdersIn } from '@hahoe/core';
import { COPIED, copiedContent, writeClipboard, type Copied } from '../lib/copy';
import { ask, PING } from '../lib/messages';
import { editableFrom, insert, isOurs, isPasteKey, realTarget } from '../lib/paste';
import { SITES } from '../lib/sites';
import { watchSwitch } from '../lib/store';
import { notify } from '../lib/toast';

/** How long after a click or key press a site's copy counts as one the user asked for */
const GESTURE_MS = 2000;

const RELOAD = 'Hahoe: 이 탭에서는 붙여넣는 글을 가릴 수 없어서 붙여넣지 않았습니다. 탭을 새로고침한 뒤 다시 붙여넣어 주세요.';

/** True once the extension was updated, reloaded or removed: this copy can no longer reach it. */
const orphaned = () => browser.runtime?.id == null;

/**
 * Sent when this script starts. After an update the background script adds the new version to open
 * tabs, so an older copy that hears this knows its copy warnings would only contradict the new one.
 * The page could send it too, which only silences those warnings.
 */
const STARTED = 'hahoe-started';

export default defineContentScript({
  matches: SITES.flatMap((s) => s.matches),
  // Before the page's own scripts, so this paste listener runs first
  runAt: 'document_start',
  main() {
    /** Set by the background script when it adds this script to a tab that was already open */
    const late = (globalThis as { hahoeLate?: boolean }).hahoeLate === true;

    // Tell older copies first, then listen, so this copy does not hear itself
    document.dispatchEvent(new CustomEvent(STARTED));
    let replaced = false;
    document.addEventListener(STARTED, () => (replaced = true));

    const autoMask = watchSwitch('autoMask');
    const autoRestore = watchSwitch('autoRestore');
    /** Counts copies, so a slow restore of an earlier copy never overwrites a later one */
    let copies = 0;

    // The background script asks before adding this script to an open tab
    browser.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
      if ((msg as { type?: unknown } | null)?.type !== PING) return false;
      sendResponse(true);
      return false;
    });

    // Copies are restored after the fact, so unlike pastes they work in a tab the script was added to late.
    // The page's copy goes through untouched (with placeholders); the restored text then replaces it.
    window.addEventListener(
      'copy',
      (e) => {
        const id = ++copies;
        if (!e.isTrusted) return;
        let copied = copiedContent();
        // A site may put its own version of the selection on the clipboard (Markdown, for example).
        // This listener runs last, after the site's own, so it can take that version instead.
        const custom = () => {
          const text = e.defaultPrevented ? e.clipboardData?.getData('text/plain') : '';
          if (text) copied = { text, html: e.clipboardData?.getData('text/html') || undefined };
        };
        window.addEventListener('copy', custom, { once: true });
        setTimeout(() => {
          window.removeEventListener('copy', custom);
          if (copied) void restoreCopy(id, copied);
        });
      },
      true,
    );
    // A site's copy button writes the clipboard right after the click or key press that asked for it.
    // The page can send COPIED itself, so it only counts that soon after a real one.
    let lastGesture = -Infinity;
    for (const type of ['click', 'keydown']) {
      window.addEventListener(type, (e) => e.isTrusted && (lastGesture = performance.now()), true);
    }
    document.addEventListener(COPIED, (e) => {
      const id = ++copies;
      if (performance.now() - lastGesture > GESTURE_MS) return;
      const detail: unknown = (e as CustomEvent<unknown>).detail;
      if (typeof detail === 'string') void restoreCopy(id, JSON.parse(detail) as Copied);
    });

    if (late) {
      // The page's listeners run before this one, so a paste event would show them the original.
      // Keyboard pastes are stopped at the key press, before there is a paste event at all.
      window.addEventListener(
        'keydown',
        (e) => {
          if (!autoMask.on || !isPasteKey(e) || !editableFrom(realTarget(e))) return;
          e.preventDefault();
          notify(RELOAD, 'error', 10_000);
        },
        true,
      );
      // Pastes from the context menu have no key press to stop
      window.addEventListener('paste', (e) => void block(e), true);
      return;
    }

    // Load the model now, so the first paste does not wait for it
    ask({ type: 'warmup' }).catch(() => {});
    window.addEventListener('paste', (e) => void onPaste(e), true);

    /** Stop a paste into a text box. Answers the box and the pasted text, or null if the paste is not ours to stop. */
    function block(e: ClipboardEvent): { editor: HTMLElement; text: string } | null {
      if (!autoMask.on || isOurs(e)) return null;
      const editor = editableFrom(realTarget(e));
      // Read the clipboard now: it is gone once the event is over
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!editor || !text.trim()) return null;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (late || orphaned()) {
        notify(RELOAD, 'error', 10_000);
        return null;
      }
      return { editor, text };
    }

    async function restoreCopy(id: number, copied: Copied) {
      if (!autoRestore.on || placeholdersIn(copied.text).size === 0) return;
      if (orphaned()) {
        // The newer copy restores it
        if (!replaced) notify('Hahoe가 업데이트되어 이 탭에서는 되돌리지 못했습니다. 탭을 새로고침해 주세요.', 'warn', 10_000);
        return;
      }
      try {
        const r = await ask({ type: 'restore', text: copied.text, html: copied.html });
        // A later copy has taken the clipboard since
        if (id !== copies) return;
        if (r.restored === 0) {
          if (r.unknown > 0) {
            notify('Hahoe: 대응표에 없는 자리표시자라 되돌리지 못했습니다. 브라우저를 닫거나 확장이 업데이트되면 대응표가 사라집니다.', 'warn', 10_000);
          }
          return;
        }
        await writeClipboard({ text: r.text, html: r.html });
        notify(`Hahoe: 복사한 글에서 ${r.restored}곳을 원래 값으로 되돌렸습니다.`);
      } catch (err) {
        console.error(err);
        notify('Hahoe: 복사한 글을 원래 값으로 되돌리지 못했습니다. 사이드 패널에서 되돌려 주세요.', 'warn', 10_000);
      }
    }

    async function onPaste(e: ClipboardEvent) {
      const paste = block(e);
      if (!paste) return;
      const { editor, text } = paste;
      const where = realTarget(e);
      const target = where instanceof Element ? where : editor;
      const slow = setTimeout(() => notify('Hahoe: 개인정보를 가리는 중입니다…', 'info', 0), 300);
      try {
        const r = await ask({ type: 'paste', text });
        clearTimeout(slow);
        insert(editor, target, r.masked);
        if (r.model !== 'ready') {
          notify('Hahoe: 탐지 모델 없이 규칙으로만 가렸습니다. 이름·주소 등이 남아 있을 수 있으니 보내기 전에 확인하세요.', 'warn', 10_000);
        } else if (r.count > 0) {
          const back = autoRestore.on ? '답변을 복사하면 원래 값으로 되돌아갑니다.' : '답변은 사이드 패널에서 되돌릴 수 있습니다.';
          notify(`Hahoe: 개인정보 ${r.count}곳을 가렸습니다. ${back}`);
        } else {
          notify('Hahoe: 가릴 개인정보를 찾지 못해 그대로 붙여넣었습니다.');
        }
      } catch (err) {
        clearTimeout(slow);
        console.error(err);
        notify('Hahoe: 가리지 못해서 붙여넣지 않았습니다. 사이드 패널에서 가려 주세요.', 'error', 10_000);
      }
    }
  },
});
