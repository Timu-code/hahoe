/**
 * The header's install button. Chrome and Edge fire beforeinstallprompt once the page can be installed
 * as an app; the button then shows and opens their install dialog. Other browsers install from their own
 * menu (Safari: Share, then Add to Home Screen) and never fire it, so the button stays hidden there, as it
 * does in the installed app itself.
 */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function offerInstall(button: HTMLButtonElement) {
  let waiting: InstallPrompt | null = null;
  const hide = () => {
    // Keep keyboard focus in the header when the focused button goes away
    if (document.activeElement === button) (button.nextElementSibling as HTMLElement | null)?.focus();
    button.hidden = true;
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    // The button offers it, instead of the banner some browsers show on their own
    e.preventDefault();
    waiting = e as InstallPrompt;
    button.hidden = false;
  });
  button.addEventListener('click', () => {
    if (!waiting) return;
    // A prompt opens once. If the dialog is turned down, the browser fires a new one later.
    void waiting.prompt();
    waiting = null;
    hide();
  });
  window.addEventListener('appinstalled', () => {
    waiting = null;
    hide();
  });
}
