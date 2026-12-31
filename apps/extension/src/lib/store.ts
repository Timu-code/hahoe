/**
 * What the extension keeps, and where.
 * - chrome.storage.session (memory only): the mapping and the words always masked, since both hold
 *   personal data. Chrome clears it when the browser closes and when the extension is updated, reloaded
 *   or turned off. It is not kept over an update on purpose: that would write the values to disk.
 *   Content scripts cannot read it (its default access level).
 * - chrome.storage.local (on disk, not encrypted): settings, and the words always masked only if the
 *   user chose to keep them on this device. Also the highest number given to each type, never a value: the numbers go
 *   on after the browser restarts, so an answer from before does not get the value of someone else.
 * The privacy policy (apps/web/privacy.html, with its date) and the welcome page tell the user all of this.
 */
import { browser } from 'wxt/browser';
import { MaskSession, type Mapping } from '@hahoe/core';
import { DEFAULT_TYPES } from '@hahoe/ko';
import { PACK } from '@hahoe/ui/language';
import { languageReady } from './language';
import { keptTypes, typesToKeep, type SettingsValues } from './settings-file';

interface SessionData {
  mapping: Mapping;
  dictionary: string;
}

interface LocalData {
  /** Keep the words always masked on disk, so they outlive the browser session */
  keepDictionary: boolean;
  /** The words always masked, when keepDictionary is on */
  dictionary: string;
  /** Mask text pasted on AI sites */
  autoMask: boolean;
  /** Put the original values back into text copied on AI sites */
  autoRestore: boolean;
  /** Run the NER model next to the rules. Off: rules only, faster and about 150 MB lighter. */
  useModel: boolean;
  /** Say on AI sites what was masked or restored. Warnings and errors show either way. */
  doneNotices: boolean;
  /** Show masked pastes on AI sites before they go into the chat box, which waits for the user's yes */
  pastePreview: boolean;
  /** Show the original value of a placeholder on AI sites when the pointer rests on it or it is selected */
  placeholderPeek: boolean;
  /** Check a message typed on an AI site for personal data before it is sent */
  sendCheck: boolean;
  /** AI sites (lib/sites.ts ids) the user turned Hahoe off on */
  offSites: string[];
  /** Types masked by default, for the panel and for pastes alike, as typesToKeep writes them */
  enabledTypes: string[];
  /** Types masked in part only (PARTIAL_TYPES): an address down to its district, a birth date but its year */
  partialTypes: string[];
  /** Made-up values instead of placeholders for names, phone numbers and e-mail addresses */
  standIns: boolean;
  /** What an update brought is still to be told in the side panel (lib/news.ts) */
  news: true;
  /** The highest number given to each type of placeholder */
  numbers: Record<string, number>;
}

const session = <K extends keyof SessionData>(key: K) =>
  browser.storage.session.get(key) as Promise<Partial<Pick<SessionData, K>>>;
const local = <K extends keyof LocalData>(key: K) =>
  browser.storage.local.get(key) as Promise<Partial<Pick<LocalData, K>>>;

export async function getMapping(): Promise<MaskSession> {
  const [{ mapping }, { numbers }, standIns] = await Promise.all([session('mapping'), local('numbers'), getSwitch('standIns'), languageReady]);
  const stored = MaskSession.fromMapping(PACK, mapping, numbers);
  stored.standIns = standIns;
  return stored;
}
export async function setMapping(s: MaskSession): Promise<void> {
  // The numbers first: whoever hears of the new mapping reads both
  await browser.storage.local.set({ numbers: s.numbers } satisfies Partial<LocalData>);
  await browser.storage.session.set({ mapping: s.toMapping() } satisfies Partial<SessionData>);
}

export const getKeepDictionary = async () => (await local('keepDictionary')).keepDictionary === true;

/** The words always masked, from wherever the user chose to keep them */
export const getDictionary = async () =>
  ((await getKeepDictionary()) ? (await local('dictionary')).dictionary : (await session('dictionary')).dictionary) ?? '';

export const setDictionary = async (dictionary: string) => {
  if (await getKeepDictionary()) await browser.storage.local.set({ dictionary } satisfies Partial<LocalData>);
  else await browser.storage.session.set({ dictionary } satisfies Partial<SessionData>);
};

/** Move the words to disk, or back to memory only, leaving no copy in the other place. */
export async function setKeepDictionary(keep: boolean, dictionary: string): Promise<void> {
  if (keep) {
    await browser.storage.local.set({ keepDictionary: true, dictionary } satisfies Partial<LocalData>);
    await browser.storage.session.remove('dictionary');
  } else {
    await browser.storage.session.set({ dictionary } satisfies Partial<SessionData>);
    // Back to the default, both at once: a browser closed in between would keep the words
    await browser.storage.local.remove(['keepDictionary', 'dictionary']);
  }
}

/** On/off settings, and what each is until the user changes it */
const SWITCH_DEFAULTS = { autoMask: true, autoRestore: true, useModel: true, doneNotices: true, pastePreview: false, placeholderPeek: true, sendCheck: true, standIns: false };
/** Whether there is news to tell, now and each time that changes: another window may have it closed */
export function watchNews(cb: (untold: boolean) => void): void {
  const read = async () => cb((await local('news')).news === true);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.news) void read();
  });
  void read();
}
export const setNews = (untold: boolean) =>
  untold ? browser.storage.local.set({ news: true } satisfies Partial<LocalData>) : browser.storage.local.remove('news');

export type Switch = keyof typeof SWITCH_DEFAULTS;

export const getSwitch = async (key: Switch) => (await local(key))[key] ?? SWITCH_DEFAULTS[key];
export const setSwitch = (key: Switch, on: boolean) => browser.storage.local.set({ [key]: on });

export const getEnabledTypes = async (): Promise<ReadonlySet<string>> => {
  const { enabledTypes } = await local('enabledTypes');
  return enabledTypes ? keptTypes(enabledTypes) : DEFAULT_TYPES;
};
export const setEnabledTypes = (types: ReadonlySet<string>) =>
  browser.storage.local.set({ enabledTypes: typesToKeep(types) } satisfies Partial<LocalData>);

export const getPartialTypes = async (): Promise<ReadonlySet<string>> => new Set((await local('partialTypes')).partialTypes ?? []);
export const setPartialTypes = (types: Iterable<string>) =>
  browser.storage.local.set({ partialTypes: [...types] } satisfies Partial<LocalData>);

/** The AI sites Hahoe is turned off on */
export const getOffSites = async (): Promise<ReadonlySet<string>> => new Set((await local('offSites')).offSites ?? []);

export async function setSiteOn(id: string, on: boolean): Promise<void> {
  const off = new Set(await getOffSites());
  if (on) off.delete(id);
  else off.add(id);
  await browser.storage.local.set({ offSites: [...off] } satisfies Partial<LocalData>);
}

/** Call back when an AI site is turned on or off. */
export function onOffSitesChange(cb: (off: ReadonlySet<string>) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.offSites) cb(new Set((changes.offSites.newValue as string[] | undefined) ?? []));
  });
}

/** Whether Hahoe works on one AI site, kept up to date */
export function watchSite(id: string): { readonly on: boolean } {
  const state = { on: true };
  void getOffSites().then((off) => (state.on = !off.has(id)));
  onOffSitesChange((off) => (state.on = !off.has(id)));
  return state;
}

/** Settings that go back to their defaults with resetSettings. The words always masked are the user's own data and stay. */
const SETTINGS: (keyof LocalData)[] = [
  'autoMask',
  'autoRestore',
  'useModel',
  'doneNotices',
  'pastePreview',
  'placeholderPeek',
  'sendCheck',
  'offSites',
  'enabledTypes',
  'partialTypes',
  'standIns',
];

/** The language goes back to the browser's too, but stays out of a settings file, as the theme does */
export const resetSettings = () => browser.storage.local.remove([...SETTINGS, 'language']);

/** The settings as they apply now, for a settings file. The words always masked go in only when asked. */
export async function getSettings(withWords: boolean): Promise<SettingsValues> {
  const switches = await Promise.all((Object.keys(SWITCH_DEFAULTS) as Switch[]).map(async (k) => [k, await getSwitch(k)] as const));
  const [offSites, enabledTypes, partialTypes] = await Promise.all([getOffSites(), getEnabledTypes(), getPartialTypes()]);
  return {
    ...Object.fromEntries(switches),
    offSites: [...offSites],
    enabledTypes: typesToKeep(enabledTypes),
    partialTypes: [...partialTypes],
    ...(withWords ? { dictionary: await getDictionary() } : {}),
  };
}

/** Replace the settings with those from a file. Ones it lacks go back to their defaults; the words change only if it has them. */
export async function applySettings(values: SettingsValues): Promise<void> {
  const { dictionary, ...settings } = values;
  await browser.storage.local.remove(SETTINGS.filter((k) => !(k in settings)));
  await browser.storage.local.set(settings);
  if (dictionary !== undefined) await setDictionary(dictionary);
}

/**
 * Call back when a setting stored on disk changes, from this page or another one (the side panel and
 * the options page show the same settings). The words always masked may live in either storage area.
 */
export function onSettingsChange(cb: () => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const keys = Object.keys(changes);
    if (keys.includes('dictionary') || (area === 'local' && keys.some((k) => (SETTINGS as string[]).includes(k) || k === 'keepDictionary'))) cb();
  });
}

/** Call back with the new mapping whenever it changes, from any part of the extension. */
export function onMappingChange(cb: (s: MaskSession) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && changes.mapping) void getMapping().then(cb);
  });
}

/** Call back when a switch is turned on or off. */
export function onSwitchChange(key: Switch, cb: (on: boolean) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[key]) cb((changes[key].newValue as boolean | undefined) ?? SWITCH_DEFAULTS[key]);
  });
}

/** The current value of a switch, kept up to date */
export function watchSwitch(key: Switch): { readonly on: boolean } {
  const state = { on: SWITCH_DEFAULTS[key] };
  void getSwitch(key).then((on) => (state.on = on));
  onSwitchChange(key, (on) => (state.on = on));
  return state;
}
