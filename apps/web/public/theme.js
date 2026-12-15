// Picks the theme, and the installed app's screen, before the first paint, so the page never flashes the wrong one.
// A choice made with the header button is kept in localStorage; without one the system setting is followed.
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
  }

  apply();
  media.addEventListener('change', function () {
    if (!stored()) apply();
  });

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
