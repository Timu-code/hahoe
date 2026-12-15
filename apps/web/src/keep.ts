/**
 * Keeping the mapping while the user goes to an AI app and back: in the installed app only, and only
 * when the user turns it on. A phone may close the app in the background, and a share opens the page
 * again; either way the mapping in memory is gone. sessionStorage lasts until the app window closes,
 * but the browser writes it to disk, so it stays off until asked for (SECURITY.md).
 */
import type { Mapping } from '@hahoe/core';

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

/** Turns keeping on or off, and saves or removes the mapping to match */
export function setKeep(on: boolean, mapping: Mapping): void {
  try {
    if (on) localStorage.setItem(SETTING, 'on');
    else localStorage.removeItem(SETTING);
  } catch {
    // Storage can be blocked; then nothing is kept
  }
  saveMapping(mapping);
}

/** The kept mapping as stored, for MaskSession.fromMapping, or nothing while keeping is off */
export function savedMapping(): unknown {
  if (!keepOn()) return null;
  try {
    return JSON.parse(sessionStorage.getItem(MAPPING) ?? 'null');
  } catch {
    return null;
  }
}

/** Saves the mapping while keeping is on. Otherwise, and for an empty mapping, removes what was saved. */
export function saveMapping(mapping: Mapping): void {
  try {
    if (keepOn() && mapping.entries.length > 0) sessionStorage.setItem(MAPPING, JSON.stringify(mapping));
    else sessionStorage.removeItem(MAPPING);
  } catch {
    // Storage can be blocked; the mapping then lives in memory only
  }
}
