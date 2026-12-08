/**
 * What the extension keeps, and where.
 * - chrome.storage.session (memory only, cleared when the browser closes): the mapping and the words
 *   always masked, since both hold personal data. Content scripts cannot read it (its default access level).
 * - chrome.storage.local (on disk): settings that hold no personal data.
 */
import { browser } from 'wxt/browser';
import { MaskSession, type Entry } from '@hahoe/core';
import { DEFAULT_TYPES, ko } from '@hahoe/ko';

interface SessionData {
  mapping: Entry[];
  dictionary: string;
}

interface LocalData {
  /** Mask text pasted on AI sites */
  autoMask: boolean;
  /** Put the original values back into text copied on AI sites */
  autoRestore: boolean;
  /** Types masked by default, for the panel and for pastes alike */
  enabledTypes: string[];
}

const session = <K extends keyof SessionData>(key: K) =>
  browser.storage.session.get(key) as Promise<Partial<Pick<SessionData, K>>>;
const local = <K extends keyof LocalData>(key: K) =>
  browser.storage.local.get(key) as Promise<Partial<Pick<LocalData, K>>>;

export const getMapping = async () => MaskSession.fromEntries(ko, (await session('mapping')).mapping ?? []);
export const setMapping = (s: MaskSession) => browser.storage.session.set({ mapping: s.entries } satisfies Partial<SessionData>);

export const getDictionary = async () => (await session('dictionary')).dictionary ?? '';
export const setDictionary = (dictionary: string) => browser.storage.session.set({ dictionary } satisfies Partial<SessionData>);

/** Switches for the AI sites. Each is on unless turned off. */
export type Switch = 'autoMask' | 'autoRestore';

export const getSwitch = async (key: Switch) => (await local(key))[key] !== false;
export const setSwitch = (key: Switch, on: boolean) => browser.storage.local.set({ [key]: on });

export const getEnabledTypes = async (): Promise<ReadonlySet<string>> => {
  const { enabledTypes } = await local('enabledTypes');
  return enabledTypes ? new Set(enabledTypes) : DEFAULT_TYPES;
};
export const setEnabledTypes = (types: Iterable<string>) =>
  browser.storage.local.set({ enabledTypes: [...types] } satisfies Partial<LocalData>);

/** Call back with the new mapping whenever it changes, from any part of the extension. */
export function onMappingChange(cb: (s: MaskSession) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && changes.mapping) cb(MaskSession.fromEntries(ko, (changes.mapping.newValue as Entry[]) ?? []));
  });
}

/** Call back when a switch is turned on or off. */
export function onSwitchChange(key: Switch, cb: (on: boolean) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[key]) cb(changes[key].newValue !== false);
  });
}

/** The current value of a switch, kept up to date */
export function watchSwitch(key: Switch): { readonly on: boolean } {
  const state = { on: true };
  void getSwitch(key).then((on) => (state.on = on));
  onSwitchChange(key, (on) => (state.on = on));
  return state;
}
