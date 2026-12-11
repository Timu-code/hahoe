/**
 * Text shared from another app. On Android the installed app shows in the share sheet (share_target in
 * vite.config.ts). The service worker takes the shared text and opens the page with #shared, then hands
 * the text over when the page asks for it (src/sw.ts).
 *
 * Resolves the shared text, or null when the page was not opened by a share.
 */
export async function sharedText(): Promise<string | null> {
  if (location.hash !== '#shared') return null;
  // Off the address, so a reload or a bookmark does not ask again
  history.replaceState(null, '', location.pathname + location.search);
  const sw = navigator.serviceWorker;
  const worker = sw?.controller;
  if (!worker) return null;
  return new Promise((resolve) => {
    const take = (e: MessageEvent) => {
      if (e.data?.type !== 'shared') return;
      sw.removeEventListener('message', take);
      resolve(typeof e.data.text === 'string' && e.data.text ? e.data.text : null);
    };
    sw.addEventListener('message', take);
    sw.startMessages();
    worker.postMessage('share-ready');
  });
}
