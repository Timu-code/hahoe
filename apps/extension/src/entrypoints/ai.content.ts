/**
 * Paste masking on AI chat sites (lib/sites.ts).
 * A paste into the chat box is stopped before the page sees it, masked by the extension, and put back
 * as masked text. If masking fails, nothing is pasted: the original text never reaches the page.
 */
import { defineContentScript } from 'wxt/utils/define-content-script';
import { ask } from '../lib/messages';
import { editableFrom, insert, ours } from '../lib/paste';
import { SITES } from '../lib/sites';
import { getAutoMask, onAutoMaskChange } from '../lib/store';
import { notify } from '../lib/toast';

export default defineContentScript({
  matches: SITES.flatMap((s) => s.matches),
  // Before the page's own scripts, so this paste listener runs first
  runAt: 'document_start',
  main() {
    let autoMask = true;
    void getAutoMask().then((on) => (autoMask = on));
    onAutoMaskChange((on) => (autoMask = on));
    // Load the model now, so the first paste does not wait for it
    ask({ type: 'warmup' }).catch(() => {});

    window.addEventListener('paste', (e) => void onPaste(e), true);

    async function onPaste(e: ClipboardEvent) {
      if (!autoMask || ours.has(e)) return;
      const editor = editableFrom(e.target);
      // Read the clipboard now: it is gone once the event is over
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!editor || !text.trim()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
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
