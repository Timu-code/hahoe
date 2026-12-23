<script lang="ts">
  // The button that switches between the light and the dark screen, in the side panel and on the options page
  import { PANEL, SHARED } from '@hahoe/texts';
  import { onMount } from 'svelte';
  import { spread } from '../../../web/src/motion';
  import { isDark, onThemeChange, switchTheme } from '../lib/theme';

  let dark = $state(isDark());
  onMount(() => onThemeChange(() => (dark = isDark())));
</script>

<!-- The icon and the tooltip say where the button goes; the pressed state says where the page is -->
<button type="button" class="icon-button turn" aria-pressed={dark} aria-label={PANEL.darkScreen} title={dark ? SHARED.toLight : SHARED.toDark} onclick={(e) => spread(e.currentTarget, switchTheme)}>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    {#if dark}
      <circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    {:else}
      <path d="M20 14.6A8.4 8.4 0 1 1 9.4 4a6.8 6.8 0 0 0 10.6 10.6z" />
    {/if}
  </svg>
</button>
