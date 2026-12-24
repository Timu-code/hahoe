import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Changes = Record<string, { newValue?: unknown }>;
let stored: Record<string, unknown> = {};
let listeners: ((changes: Changes, area: string) => void)[] = [];
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: { get: async () => stored },
      onChanged: { addListener: (cb: (changes: Changes, area: string) => void) => listeners.push(cb) },
    },
  },
}));
const choose = (newValue?: string) => listeners.forEach((cb) => cb({ language: { newValue } }, 'local'));

const reload = vi.fn();
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('__HAHOE_ENGLISH__', true);
  vi.stubGlobal('navigator', { languages: ['ko-KR'] });
  vi.stubGlobal('location', { reload });
  reload.mockClear();
  stored = {};
  listeners = [];
});
afterEach(() => void vi.unstubAllGlobals());

it('starts in the stored language and follows it from then on', async () => {
  stored = { language: 'en' };
  const { languageReady, followLanguage } = await import('../src/lib/language');
  const texts = await import('@hahoe/texts');
  await languageReady;
  expect(texts.SITE.close).toBe('Close');
  // Heard once the texts have turned
  const heard: string[] = [];
  followLanguage(() => heard.push(texts.SITE.close));
  choose('ko');
  choose('en');
  // Back to the browser's, which is Korean here
  choose();
  expect(heard).toEqual(['닫기', 'Close', '닫기']);
});

it('tells the settings the choice, also when it was made elsewhere', async () => {
  stored = { language: 'en' };
  const { watchLanguageChoice } = await import('../src/lib/language');
  const heard: string[] = [];
  watchLanguageChoice((choice) => heard.push(choice));
  await vi.waitFor(() => expect(heard).toEqual(['en']));
  choose('ko');
  choose();
  expect(heard).toEqual(['en', 'ko', '']);
});

it('opens a page again only for another language, and not while it holds a text', async () => {
  const { reopenInLanguage } = await import('../src/lib/language');
  let text = '';
  reopenInLanguage(() => text !== '');
  choose('ko');
  expect(reload).not.toHaveBeenCalled();
  text = 'something typed';
  choose('en');
  expect(reload).not.toHaveBeenCalled();
  text = '';
  choose('en');
  expect(reload).toHaveBeenCalledOnce();
});

it('does nothing in a build that offers Korean only', async () => {
  vi.unstubAllGlobals();
  stored = { language: 'en' };
  const { followLanguage, languageReady, reopenInLanguage, watchLanguageChoice } = await import('../src/lib/language');
  await languageReady;
  followLanguage();
  reopenInLanguage();
  watchLanguageChoice(() => {});
  expect(listeners).toEqual([]);
  expect((await import('@hahoe/texts')).LANGUAGE).toBe('ko');
});
