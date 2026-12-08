// Picks the theme before the first paint, so the page never flashes the wrong one.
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
})();
