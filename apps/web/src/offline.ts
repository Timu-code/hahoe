/**
 * Offline support. The service worker built by vite-plugin-pwa (see vite.config.ts and src/sw.ts) saves
 * the page when it installs, and the NER model and the WASM runtime the first time the page loads them,
 * so the page opens without a network after the first visit.
 */
import { desktop } from './desktop';

/** Saving the page takes a few seconds, more on a slow network. The model does not wait longer than this. */
const TAKE_OVER_MS = 30_000;

/**
 * Register the service worker and resolve true once it controls this page.
 *
 * On the first visit this waits until the service worker has saved the page and taken over, so the
 * model the page loads next goes through it and is saved.
 * Resolves false when no service worker will control the page: in the Windows program, in dev, without browser support,
 * when the install fails, or after a hard reload that bypasses the service worker. Also when it takes too long: the
 * install waits for every file it saves, and with one that never comes the page would go without the model.
 */
export async function offlineReady(): Promise<boolean> {
  if (desktop || !import.meta.env.PROD || !('serviceWorker' in navigator)) return false;
  const late = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), TAKE_OVER_MS));
  return Promise.race([takesOver(), late]);
}

async function takesOver(): Promise<boolean> {
  const sw = navigator.serviceWorker;
  try {
    const reg = await sw.register('./sw.js', { scope: './' });
    if (sw.controller) return true;
    const installing = reg.installing;
    // An update with an older version already active waits for every tab to close, so it will not take over now.
    if (!installing || reg.active) return false;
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
