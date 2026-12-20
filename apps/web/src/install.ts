/**
 * The install buttons, in the header and, on a phone, at the end of the page. Chrome and Edge fire beforeinstallprompt once the page can be installed
 * as an app; the buttons then show and open their install dialog. Other browsers install from their own
 * menu (Safari: Share, then Add to Home Screen) and never fire it, so the buttons stay hidden there, as it
 * does in the installed app itself.
 */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function offerInstall(...buttons: HTMLButtonElement[]) {
  let waiting: InstallPrompt | null = null;
  const hide = () => {
    for (const button of buttons) {
      const focused = document.activeElement === button;
      button.hidden = true;
      // Keep keyboard focus beside the button when it goes away: on the theme button, or on the words about installing
      if (focused) document.getElementById(button.id === 'install' ? 'theme' : 'install-how')?.focus();
    }
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    // The buttons offer it, instead of the banner some browsers show on their own
    e.preventDefault();
    waiting = e as InstallPrompt;
    for (const button of buttons) button.hidden = false;
  });
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (!waiting) return;
      // A prompt opens once. If the dialog is turned down, the browser fires a new one later.
      void waiting.prompt();
      waiting = null;
      hide();
    });
  }
  window.addEventListener('appinstalled', () => {
    waiting = null;
    hide();
    document.getElementById('install-how')!.hidden = true;
  });
}
