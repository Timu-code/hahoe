/**
 * A short notice at the bottom of an AI site's page. It lives in a closed shadow root so the page's
 * CSS cannot change it, and is styled through element.style because a page's CSP may block <style>.
 * It never shows the pasted text, only counts and advice.
 */
export type ToastKind = 'info' | 'warn' | 'error';

const COLORS: Record<ToastKind, { bg: string; ink: string }> = {
  info: { bg: '#1f1d1a', ink: '#fffaf5' },
  warn: { bg: '#9a5b00', ink: '#fffaf5' },
  error: { bg: '#8a3a28', ink: '#fffaf5' },
};

let box: HTMLDivElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function ensureBox(): HTMLDivElement {
  if (box?.isConnected) return box;
  const host = document.createElement('hahoe-toast');
  const root = host.attachShadow({ mode: 'closed' });
  box = document.createElement('div');
  box.setAttribute('role', 'status');
  Object.assign(box.style, {
    position: 'fixed',
    left: '50%',
    bottom: '24px',
    transform: 'translateX(-50%)',
    zIndex: '2147483647',
    maxWidth: 'min(560px, calc(100vw - 32px))',
    padding: '10px 16px',
    borderRadius: '10px',
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.2)',
    font: '14px/1.5 "Pretendard Variable", Pretendard, -apple-system, "Malgun Gothic", sans-serif',
    wordBreak: 'keep-all',
    display: 'none',
  } satisfies Partial<CSSStyleDeclaration>);
  root.append(box);
  document.documentElement.append(host);
  return box;
}

/** Show a notice. ms = 0 keeps it until the next one. */
export function notify(text: string, kind: ToastKind = 'info', ms = 5000): void {
  const el = ensureBox();
  el.textContent = text;
  el.style.background = COLORS[kind].bg;
  el.style.color = COLORS[kind].ink;
  el.style.display = 'block';
  clearTimeout(timer);
  if (ms > 0) timer = setTimeout(() => (el.style.display = 'none'), ms);
}
