/**
 * Keeping the mapping while the user goes to an AI app and back: in the installed app only, and only
 * when the user turns it on. A phone may close the app in the background, and a share opens the page
 * again; either way the mapping in memory is gone. sessionStorage lasts until the app window closes,
 * but the browser writes it to disk, so it stays off until asked for (SECURITY.md).
 */
import type { Entry } from '@hahoe/core';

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
export function setKeep(on: boolean, entries: readonly Entry[]): void {
  try {
    if (on) localStorage.setItem(SETTING, 'on');
    else localStorage.removeItem(SETTING);
  } catch {
    // Storage can be blocked; then nothing is kept
  }
  saveMapping(entries);
}

const isEntry = (e: unknown): e is Entry =>
  typeof e === 'object' && e !== null && ['tag', 'original', 'type'].every((k) => typeof (e as Record<string, unknown>)[k] === 'string');

/** The kept mapping, or none while keeping is off */
export function savedMapping(): Entry[] {
  if (!keepOn()) return [];
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(MAPPING) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isEntry) : [];
  } catch {
    return [];
  }
}

/** Saves the mapping while keeping is on. Otherwise, and for an empty mapping, removes what was saved. */
export function saveMapping(entries: readonly Entry[]): void {
  try {
    if (keepOn() && entries.length > 0) sessionStorage.setItem(MAPPING, JSON.stringify(entries));
    else sessionStorage.removeItem(MAPPING);
  } catch {
    // Storage can be blocked; the mapping then lives in memory only
  }
}
