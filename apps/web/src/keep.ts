/**
 * Keeping the mapping while the user goes to an AI app and back: in the installed app only, and only
 * when the user turns it on. A phone may close the app in the background, and a share opens the page
 * again; either way the mapping in memory is gone. sessionStorage lasts until the app window closes,
 * but the browser writes it to disk, so it stays off until asked for (SECURITY.md).
 */
import { MaskSession, type LanguagePack } from '@hahoe/core';

const SETTING = 'hahoe-keep-mapping';
const MAPPING = 'hahoe-mapping';

/** Opened as an installed app, not in a browser tab (navigator.standalone is Safari's) */
export function installed(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** Whether the mapping is kept: never in a browser tab, even if the setting was turned on in the app */
export function keepOn(): boolean {
  try {
    return installed() && localStorage.getItem(SETTING) === 'on';
  } catch {
    return false;
  }
}

/** Whether the mapping is there again when the page opens anew: storing it can fail */
export function isKept(): boolean {
  try {
    return keepOn() && sessionStorage.getItem(MAPPING) !== null;
  } catch {
    return false;
  }
}

/** Turns keeping on or off, and saves or removes the mapping to match */
export function setKeep(on: boolean, session: MaskSession): void {
  try {
    if (on) localStorage.setItem(SETTING, 'on');
    else localStorage.removeItem(SETTING);
  } catch {
    // Storage can be blocked; then nothing is kept
  }
  saveMapping(session);
}

/** The kept mapping, or an empty one while keeping is off */
export function savedMapping(pack: LanguagePack): MaskSession {
  try {
    const saved = keepOn() ? JSON.parse(sessionStorage.getItem(MAPPING) ?? 'null') : null;
    return MaskSession.fromMapping(pack, saved, saved?.numbers);
  } catch {
    return new MaskSession(pack);
  }
}

/**
 * Saves the mapping while keeping is on, and otherwise removes what was saved. The numbers are saved with it, as they
 * also go past placeholders that a text held without a value.
 */
export function saveMapping(session: MaskSession): void {
  try {
    if (keepOn() && Object.keys(session.numbers).length) sessionStorage.setItem(MAPPING, JSON.stringify({ ...session.toMapping(), numbers: session.numbers }));
    else sessionStorage.removeItem(MAPPING);
  } catch {
    // Storage can be full or blocked; the mapping then lives in memory only, and an older one is no use
    try {
      sessionStorage.removeItem(MAPPING);
    } catch {
      // Blocked
    }
  }
}
