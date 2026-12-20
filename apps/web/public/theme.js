// Picks the theme, and the installed app's screen, before the first paint, so the page never flashes the wrong one.
// A choice made with the header button is kept in localStorage; without one the system setting is followed.
// The extension's pages load this same file (apps/extension/wxt.config.ts).
(function () {
  var KEY = 'hahoe-theme';
  var media = window.matchMedia('(prefers-color-scheme: dark)');

  function stored() {
    try {
      return localStorage.getItem(KEY);
    } catch (e) {
      return null;
    }
  }

  function apply() {
    var choice = stored();
    var dark = choice ? choice === 'dark' : media.matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    paintBar();
  }

  // The browser's own bar, or the phone's status bar over the installed app, takes the page's colour
  function paintBar() {
    var bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.setAttribute('content', document.documentElement.dataset.theme === 'dark' ? '#171a2b' : '#fcfcfe');
  }

  apply();
  media.addEventListener('change', function () {
    if (!stored()) apply();
  });
  // Chosen in another tab, or in the side panel while the options page is open
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === null) apply();
  });
  // The header button sets the theme itself (src/main.ts)
  new MutationObserver(paintBar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // The installed app on a touch screen gets a phone app's screen (src/app-screen.ts), on the page that
  // has one. Decided once, so turning the phone never swaps the layout under the user. The same check
  // as installed() in src/keep.ts.
  var root = document.documentElement;
  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (root.hasAttribute('data-app-screen') && standalone && window.matchMedia('(pointer: coarse)').matches) {
    root.dataset.app = '';
    // Up to the screen's edges, so the bars at the bottom can keep clear of the home indicator themselves
    var viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) viewport.setAttribute('content', viewport.getAttribute('content') + ', viewport-fit=cover');
  }
})();
