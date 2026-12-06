/**
 * Offline support. The service worker built by vite-plugin-pwa (see vite.config.ts) precaches the page,
 * the NER model and the WASM runtime, so the page opens without a network after the first visit.
 */

export type OfflineState = 'saving';

/**
 * Register the service worker and resolve true once it controls this page.
 *
 * On the first visit this waits until the precache is filled, so the model is downloaded once
 * (by the service worker) instead of twice (once by the page, once by the precache).
 * Resolves false when no service worker will control the page: in dev, without browser support,
 * when the install fails, or after a hard reload that bypasses the service worker.
 */
export async function offlineReady(onState?: (state: OfflineState) => void): Promise<boolean> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return false;
  const sw = navigator.serviceWorker;
  try {
    const reg = await sw.register('./sw.js', { scope: './' });
    if (sw.controller) return true;
    const installing = reg.installing;
    // An update with an older version already active waits for every tab to close, so it will not take over now.
    if (!installing || reg.active) return false;
    onState?.('saving');
    return await new Promise<boolean>((resolve) => {
      sw.addEventListener('controllerchange', () => resolve(true), { once: true });
      installing.addEventListener('statechange', () => {
        if (installing.state === 'redundant') resolve(false);
      });
    });
  } catch (err) {
    console.warn('Service worker registration failed', err);
    return false;
  }
}
