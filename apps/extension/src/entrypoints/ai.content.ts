/**
 * Paste masking on AI chat sites (lib/sites.ts).
 * A paste into the chat box is stopped before the page sees it, masked by the extension, and put back
 * as masked text. If masking fails, nothing is pasted: the original text never reaches the page.
 *
 * This only holds when the script starts before the page's own scripts, which register paste
 * listeners of their own (ChatGPT has one on window). Chrome starts it that way in pages loaded after
 * the extension was installed. In a tab that was already open, the background script adds it late
 * (coverOpenTabs), and it then blocks pastes and asks for the tab to be reloaded.
 */
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { ask, PING } from '../lib/messages';
import { editableFrom, insert, isOurs, isPasteKey } from '../lib/paste';
import { SITES } from '../lib/sites';
import { getAutoMask, onAutoMaskChange } from '../lib/store';
import { notify } from '../lib/toast';

const RELOAD = 'Hahoe: 이 탭에서는 붙여넣는 글을 가릴 수 없어서 붙여넣지 않았습니다. 탭을 새로고침한 뒤 다시 붙여넣어 주세요.';

/** True once the extension was updated, reloaded or removed: this copy can no longer reach it. */
const orphaned = () => browser.runtime?.id == null;

export default defineContentScript({
  matches: SITES.flatMap((s) => s.matches),
  // Before the page's own scripts, so this paste listener runs first
  runAt: 'document_start',
  main() {
    /** Set by the background script when it adds this script to a tab that was already open */
    const late = (globalThis as { hahoeLate?: boolean }).hahoeLate === true;

    let autoMask = true;
    void getAutoMask().then((on) => (autoMask = on));
    onAutoMaskChange((on) => (autoMask = on));

    // The background script asks before adding this script to an open tab
    browser.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
      if ((msg as { type?: unknown } | null)?.type !== PING) return false;
      sendResponse(true);
      return false;
    });

    if (late) {
      // The page's listeners run before this one, so a paste event would show them the original.
      // Keyboard pastes are stopped at the key press, before there is a paste event at all.
      window.addEventListener(
        'keydown',
        (e) => {
          if (!autoMask || !isPasteKey(e) || !editableFrom(e.target)) return;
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
      if (!autoMask || isOurs(e)) return null;
      const editor = editableFrom(e.target);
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

    async function onPaste(e: ClipboardEvent) {
      const paste = block(e);
      if (!paste) return;
      const { editor, text } = paste;
      const target = e.target instanceof Element ? e.target : editor;
      const slow = setTimeout(() => notify('Hahoe: 개인정보를 가리는 중입니다…', 'info', 0), 300);
      try {
        const r = await ask({ type: 'paste', text });
        clearTimeout(slow);
        insert(editor, target, r.masked);
        if (r.model !== 'ready') {
          notify('Hahoe: 탐지 모델 없이 규칙으로만 가렸습니다. 이름·주소 등이 남아 있을 수 있으니 보내기 전에 확인하세요.', 'warn', 10_000);
        } else if (r.count > 0) {
          notify(`Hahoe: 개인정보 ${r.count}곳을 가렸습니다. 답변은 사이드 패널에서 되돌릴 수 있습니다.`);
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
