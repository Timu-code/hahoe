/** The light or dark screen. public/theme.js of the web page, which these pages share, picks the first one. */
const KEY = 'hahoe-theme';
const root = document.documentElement;

export const isDark = () => root.dataset.theme === 'dark';

/** Switches the screen and remembers the choice for every page of the extension */
export function switchTheme(): void {
  const dark = !isDark();
  root.dataset.theme = dark ? 'dark' : 'light';
  // Choosing what Chrome shows means following Chrome again
  if (dark === matchMedia('(prefers-color-scheme: dark)').matches) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, root.dataset.theme);
}

/** Back to the light or dark of Chrome, with the other settings' defaults */
export function followChrome(): void {
  localStorage.removeItem(KEY);
  root.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Call back when the theme changes, from this page's button, another page's, or Chrome */
export function onThemeChange(cb: () => void): () => void {
  const watcher = new MutationObserver(cb);
  watcher.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  return () => watcher.disconnect();
}
