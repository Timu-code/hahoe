<script lang="ts">
  // The settings, the same behind the side panel's gear button and on the options page. They are in parts: the
  // panel has room for the list of them or for one of them, the options page for both side by side.
  // Each change is stored at once, and a change made on the other page shows here too.
  import { onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { browser } from 'wxt/browser';
  import { DEFAULT_TYPES, LABELS, PARTIAL_TYPES } from '@hahoe/ko';
  import { LANGUAGE, languageOf, OFFERED, PANEL, SHARED, textsIn } from '@hahoe/texts';
  import { saveFile } from '@hahoe/ui/files';
  import { KINDS } from '@hahoe/ui/language';
  import { calm, fadeOver, SPRING } from '@hahoe/ui/motion';
  import { fromSettingsFile, MAX_FILE_BYTES, toSettingsFile } from '../lib/settings-file';
  import { SITES } from '../lib/sites';
  import * as store from '../lib/store';
  import { setLanguageChoice, watchLanguageChoice } from '../lib/language';
  import { chooseTheme, chosenTheme, onThemeChange } from '../lib/theme';

  /**
   * level: the heading level of the parts, 3 under the side panel's settings heading, 2 on the options page.
   * slim: a part takes the place of the list. part: the one that is open, null for the list.
   */
  let { level = 3, slim = true, part = $bindable(null) }: { level?: 2 | 3; slim?: boolean; part?: string | null } = $props();
  const heading = $derived(`h${level}`);

  const SHOWN_TYPES = KINDS.groups.flatMap(([, types]) => types);

  const offSites = new SvelteSet<string>();
  let autoMask = $state(true);
  let autoRestore = $state(true);
  let doneNotices = $state(true);
  let pastePreview = $state(false);
  let placeholderPeek = $state(true);
  let sendCheck = $state(true);
  let useModel = $state(true);
  const enabled = new SvelteSet<string>(DEFAULT_TYPES);
  /** Types masked in part only */
  const partial = new SvelteSet<string>();
  let standIns = $state(false);
  let dictionary = $state('');
  let keepDictionary = $state(false);
  /** '' for the browser's language */
  let language = $state('');
  /** Each language by its own name, for those who read no other */
  const LANGUAGES: Readonly<Record<string, string>> = { ko: '한국어', en: 'English' };
  /** '' for what Chrome shows */
  let theme = $state(chosenTheme());
  let wordsBox = $state<HTMLInputElement>();
  let typeList = $state<HTMLElement>();
  let wayList = $state<HTMLElement>();
  /** What screen readers hear after a button that changes many settings at once */
  let announcement = $state('');
  let fileWithWords = $state(false);
  let fileInput = $state<HTMLInputElement>();
  /** What came of the last import */
  let fileNote = $state<{ text: string; warn: boolean }>();

  const typesAreDefault = $derived(SHOWN_TYPES.every((t) => enabled.has(t) === DEFAULT_TYPES.has(t)));

  /** The parts in their order, with what is chosen in each */
  const parts = $derived([
    ['sites', PANEL.sites, PANEL.sitesOn(SITES.filter((s) => !offSites.has(s.id)).map((s) => s.name).join(', '))],
    ['ai', PANEL.onSites, PANEL.itself(autoMask)],
    ['find', PANEL.find, SHARED.findsWith(useModel, dictionary.split(/[,，\n]/).filter((w) => w.trim()).length)],
    ['types', PANEL.typesTitle, SHARED.kinds(SHOWN_TYPES.filter((t) => enabled.has(t)).length)],
    ['ways', PANEL.ways, [standIns ? SHARED.madeUp : SHARED.placeholders, ...(partial.size ? [SHARED.partial] : [])].join(', ')],
    ['screen', PANEL.screen, [language && LANGUAGES[language], theme && (theme === 'dark' ? PANEL.dark : PANEL.light)].filter(Boolean).join(', ') || SHARED.system],
    ['file', PANEL.keysAndFile, PANEL.keysAndFileSays],
  ] as const);

  let box = $state<HTMLElement>();
  /** Opens a part, or with null goes back to the list. The focus goes along. */
  async function open(name: string | null) {
    const from = part;
    part = name;
    if (!slim) return;
    await tick();
    const shown = box?.querySelector<HTMLElement>(name ? `[data-part='${name}']` : 'nav');
    shown?.querySelector<HTMLElement>(name ? '.part-head button' : `[data-opens='${from}']`)?.focus();
    if (!calm()) shown?.animate([{ opacity: 0, transform: `translateX(${name ? 40 : -40}px)` }, {}], { duration: 380, easing: SPRING });
  }

  /** Writes started here and not finished. Storage passes through in-between states meanwhile. */
  let writing = 0;
  let loads = 0;

  async function load() {
    const id = ++loads;
    const [off, mask, restore, notices, preview, peek, check, model, types, partly, madeUp, words, keep] = await Promise.all([
      store.getOffSites(),
      store.getSwitch('autoMask'),
      store.getSwitch('autoRestore'),
      store.getSwitch('doneNotices'),
      store.getSwitch('pastePreview'),
      store.getSwitch('placeholderPeek'),
      store.getSwitch('sendCheck'),
      store.getSwitch('useModel'),
      store.getEnabledTypes(),
      store.getPartialTypes(),
      store.getSwitch('standIns'),
      store.getDictionary(),
      store.getKeepDictionary(),
    ]);
    // Out of date if a later load has started, or if a write from here is still under way
    if (id !== loads || writing > 0) return;
    offSites.clear();
    for (const id of off) offSites.add(id);
    autoMask = mask;
    autoRestore = restore;
    doneNotices = notices;
    pastePreview = preview;
    placeholderPeek = peek;
    sendCheck = check;
    useModel = model;
    enabled.clear();
    for (const t of types) enabled.add(t);
    partial.clear();
    for (const t of partly) partial.add(t);
    standIns = madeUp;
    // While the words are typed, each stored keystroke comes back here; an older one must not undo a newer one
    if (document.activeElement !== wordsBox) dictionary = words;
    keepDictionary = keep;
  }

  /** Store a change, then show what is stored once every write from here is done */
  async function save(write: Promise<unknown>) {
    writing++;
    try {
      await write;
    } finally {
      writing--;
    }
    if (writing === 0) await load();
  }

  function setType(t: string, on: boolean) {
    if (on) enabled.add(t);
    else enabled.delete(t);
    void save(store.setEnabledTypes(enabled));
  }

  function setPartial(t: string, on: boolean) {
    if (on) partial.add(t);
    else partial.delete(t);
    void save(store.setPartialTypes(partial));
  }

  function setStandIns(on: boolean) {
    standIns = on;
    void save(store.setSwitch('standIns', on));
  }

  /** Cleared first, so the same message is read again */
  function announce(message: string) {
    announcement = '';
    setTimeout(() => (announcement = message), 100);
  }

  async function resetTypes() {
    for (const t of SHOWN_TYPES) setType(t, DEFAULT_TYPES.has(t));
    announce(SHARED.typesReset);
    // The button hides itself, so focus goes back to the list it changed
    await tick();
    typeList?.querySelector('input')?.focus();
  }

  async function resetWays() {
    for (const t of PARTIAL_TYPES) setPartial(t, false);
    setStandIns(false);
    announce(SHARED.waysReset);
    await tick();
    wayList?.querySelector<HTMLElement>('input:enabled')?.focus();
  }

  let confirmingReset = $state(false);
  let resetButton = $state<HTMLButtonElement>();

  async function closeReset() {
    confirmingReset = false;
    await tick();
    resetButton?.focus();
  }

  async function resetAll() {
    void closeReset();
    await save(store.resetSettings());
    chooseTheme('');
    theme = '';
    announce(PANEL.settingsReset);
  }

  /** Save the settings to a file of the user's choosing, through the browser's own download */
  async function exportFile() {
    const text = toSettingsFile(await store.getSettings(fileWithWords));
    // The local date, as YYYY-MM-DD
    const name = `hahoe-settings-${new Date().toLocaleDateString('sv-SE')}.json`;
    saveFile({ name, type: 'application/json', bytes: new TextEncoder().encode(text) });
  }

  async function importFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    // Cleared, so choosing the same file again still counts as a change
    input.value = '';
    if (!file) return;
    const known = { sites: SITES.map((s) => s.id), types: Object.keys(LABELS) };
    const values = file.size <= MAX_FILE_BYTES ? fromSettingsFile(await file.text(), known) : null;
    if (values) {
      await save(store.applySettings(values));
      const words = values.dictionary === undefined ? '' : ' ' + PANEL.wordsImported;
      fileNote = { text: PANEL.settingsImported(file.name, words), warn: false };
    } else {
      fileNote = { text: PANEL.notSettings(file.name), warn: true };
    }
    announce(fileNote.text);
  }

  // Chrome lists every extension's shortcuts on one page of its own; Edge and Whale open theirs from this address too
  const openShortcuts = () => void browser.tabs.create({ url: 'chrome://extensions/shortcuts' });

  onMount(() => {
    watchLanguageChoice((choice) => (language = choice));
    void load();
    store.onSettingsChange(() => void load());
    return onThemeChange(() => (theme = chosenTheme()));
  });
</script>

{#snippet arrow(d: string)}<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path {d} fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>{/snippet}

{#snippet head(name: string)}
  <div class="part-head">
    {#if slim}
      <button type="button" class="icon-button" aria-label={SHARED.back} title={SHARED.back} onclick={() => void open(null)}>{@render arrow('M12.5 4.5 7 10l5.5 5.5')}</button>
    {/if}
    <svelte:element this={heading} id="settings-{name}" tabindex="-1">{parts.find(([id]) => id === name)![1]}</svelte:element>
  </div>
{/snippet}

<div class={['parts', { slim }]} bind:this={box}>
  <nav aria-label={SHARED.settings} hidden={slim && part !== null}>
    {#each parts as [name, title, says] (name)}
      <button type="button" data-opens={name} aria-current={slim ? undefined : part === name} onclick={() => void open(name)}>
        <span>{title}</span><small>{says}</small>
        {#if slim}{@render arrow('M7.5 4.5 13 10l-5.5 5.5')}{/if}
      </button>
    {/each}
  </nav>

  <section data-part="sites" hidden={part !== 'sites'} aria-labelledby="settings-sites">
    {@render head('sites')}
    {#each SITES as s (s.id)}
      <div class="line">
        <label for="site-{s.id}">{s.name}</label>
        <input id="site-{s.id}" type="checkbox" role="switch" checked={!offSites.has(s.id)} onchange={(e) => void save(store.setSiteOn(s.id, e.currentTarget.checked))} />
      </div>
    {/each}
    <p class="hint">{PANEL.sitesHint}</p>
  </section>

  <section data-part="ai" hidden={part !== 'ai'} aria-labelledby="settings-ai">
    {@render head('ai')}
    <div class="line">
      <label for="auto-mask">{PANEL.autoMask}</label>
      <input id="auto-mask" type="checkbox" role="switch" aria-describedby="auto-mask-hint" bind:checked={autoMask} onchange={() => void save(store.setSwitch('autoMask', autoMask))} />
      <p id="auto-mask-hint" class="hint">{PANEL.autoMaskHint}</p>
    </div>
    <div class="line">
      <label for="show-first">{PANEL.showFirst}</label>
      <input id="show-first" type="checkbox" role="switch" aria-describedby="show-first-hint" disabled={!autoMask} bind:checked={pastePreview} onchange={() => void save(store.setSwitch('pastePreview', pastePreview))} />
      <p id="show-first-hint" class="hint">{PANEL.showFirstHint}</p>
    </div>
    <div class="line">
      <label for="send-check">{PANEL.checkTyped}</label>
      <input id="send-check" type="checkbox" role="switch" aria-describedby="send-check-hint" bind:checked={sendCheck} onchange={() => void save(store.setSwitch('sendCheck', sendCheck))} />
      <p id="send-check-hint" class="hint">{PANEL.checkTypedHint}</p>
    </div>
    <div class="line">
      <label for="auto-restore">{PANEL.restoreOnCopy}</label>
      <input id="auto-restore" type="checkbox" role="switch" bind:checked={autoRestore} onchange={() => void save(store.setSwitch('autoRestore', autoRestore))} />
    </div>
    <div class="line">
      <label for="peek">{PANEL.peek}</label>
      <input id="peek" type="checkbox" role="switch" aria-describedby="peek-hint" bind:checked={placeholderPeek} onchange={() => void save(store.setSwitch('placeholderPeek', placeholderPeek))} />
      <p id="peek-hint" class="hint">{PANEL.peekHint}</p>
    </div>
    <div class="line">
      <label for="notices">{PANEL.notices}</label>
      <input id="notices" type="checkbox" role="switch" aria-describedby="notices-hint" bind:checked={doneNotices} onchange={() => void save(store.setSwitch('doneNotices', doneNotices))} />
      <p id="notices-hint" class="hint">{PANEL.noticesHint}</p>
    </div>
  </section>

  <section data-part="find" hidden={part !== 'find'} aria-labelledby="settings-find">
    {@render head('find')}
    <div class="line">
      <label for="use-model">{PANEL.useModel}</label>
      <input id="use-model" type="checkbox" role="switch" aria-describedby="use-model-hint" bind:checked={useModel} onchange={() => void save(store.setSwitch('useModel', useModel))} />
      <p id="use-model-hint" class="hint">{useModel ? (OFFERED ? `${SHARED.howFound} ${PANEL.modelsFrom}` : SHARED.howFound) : PANEL.rulesHint}</p>
    </div>
    <div class="line">
      <label for="dictionary">{PANEL.always}</label>
      <input
        id="dictionary"
        type="text"
        aria-describedby="dictionary-hint"
        placeholder={PANEL.alwaysExample}
        bind:this={wordsBox}
        bind:value={dictionary}
        oninput={() => void save(store.setDictionary(dictionary))}
        spellcheck="false"
        autocomplete="off"
      />
      <p id="dictionary-hint" class="hint">{PANEL.alwaysHint}</p>
    </div>
    <div class="line">
      <label for="keep-words">{PANEL.keep}</label>
      <input id="keep-words" type="checkbox" role="switch" aria-describedby="keep-words-hint" bind:checked={keepDictionary} onchange={() => void save(store.setKeepDictionary(keepDictionary, dictionary))} />
      <p id="keep-words-hint" class="hint">{keepDictionary ? PANEL.kept : PANEL.notKept}</p>
    </div>
  </section>

  <section data-part="types" hidden={part !== 'types'} aria-labelledby="settings-types">
    {@render head('types')}
    <div class="types" bind:this={typeList}>
      {#each KINDS.groups as [title, types] (title)}
        <!-- One set of boxes per group, so assistive tech reads the group's name with each box -->
        <fieldset class="type-group">
          <legend>{title}</legend>
          <div class="kinds">
            {#each types as t (t)}
              <label><input type="checkbox" checked={enabled.has(t)} onchange={(e) => setType(t, e.currentTarget.checked)} />{KINDS.name(t)}</label>
            {/each}
          </div>
          <!-- In view rather than in a tooltip, which touch never shows -->
          <ul class="hint">
            {#each types.filter((t) => KINDS.hints[t]) as t (t)}<li>{KINDS.name(t)}: {KINDS.hints[t]}</li>{/each}
          </ul>
        </fieldset>
      {/each}
    </div>
    {#if !typesAreDefault}<button type="button" class="ghost back-to-default" onclick={() => void resetTypes()}>{PANEL.defaults}</button>{/if}
  </section>

  <section data-part="ways" hidden={part !== 'ways'} aria-labelledby="settings-ways">
    {@render head('ways')}
    <div bind:this={wayList}>
      {#each PARTIAL_TYPES as t (t)}
        <!-- Masking a type in part means nothing while it is not masked -->
        <div class="line">
          <label for="partial-{t}">{KINDS.partial[t]}</label>
          <input id="partial-{t}" type="checkbox" role="switch" aria-describedby="partial-{t}-hint" checked={partial.has(t)} disabled={!enabled.has(t)} onchange={(e) => setPartial(t, e.currentTarget.checked)} />
          <p id="partial-{t}-hint" class="hint">{enabled.has(t) ? KINDS.partialHints[t] : SHARED.kindIsOff}</p>
        </div>
      {/each}
      <div class="line">
        <label for="stand-ins">{SHARED.standIns}</label>
        <input id="stand-ins" type="checkbox" role="switch" aria-describedby="stand-ins-hint" checked={standIns} onchange={(e) => setStandIns(e.currentTarget.checked)} />
        <p id="stand-ins-hint" class="hint">{SHARED.standInsNote}</p>
      </div>
    </div>
    {#if standIns || partial.size}<button type="button" class="ghost back-to-default" onclick={() => void resetWays()}>{PANEL.defaults}</button>{/if}
  </section>

  <section data-part="screen" hidden={part !== 'screen'} aria-labelledby="settings-screen">
    {@render head('screen')}
    {#if OFFERED}
      <!-- What is said about the change is in the language asked for: whoever asks for it may not read this one -->
      {@const next = languageOf(language)}
      {@const asked = textsIn(next)}
      <div class="line language-row">
        <label for="settings-language">{SHARED.language}</label>
        <select id="settings-language" aria-describedby="language-note" bind:value={language} onchange={() => void setLanguageChoice(language)}>
          <option value="">{SHARED.system}</option>
          {#each Object.entries(LANGUAGES) as [code, name] (code)}<option value={code} lang={code}>{name}</option>{/each}
        </select>
        <!-- Still here in the old language: the panel holds a text, so it did not open again by itself (reopenInLanguage) -->
        <p id="language-note" class="hint" role="status" lang={next}>{next === LANGUAGE ? '' : asked.PANEL.languageLater}</p>
        {#if next !== LANGUAGE}<button type="button" class="ghost" lang={next} onclick={() => location.reload()}>{asked.SHARED.languageNow}</button>{/if}
      </div>
    {/if}
    <div class="line">
      <label for="look">{PANEL.theme}</label>
      <select id="look" bind:value={theme} onchange={() => fadeOver(() => chooseTheme(theme))}>
        <option value="">{SHARED.system}</option>
        <option value="light">{PANEL.light}</option>
        <option value="dark">{PANEL.dark}</option>
      </select>
    </div>
  </section>

  <section data-part="file" hidden={part !== 'file'} aria-labelledby="settings-file">
    {@render head('file')}
    <div class="line">
      <span>{PANEL.shortcut}</span>
      <button type="button" class="ghost" onclick={openShortcuts}>{PANEL.setShortcut}</button>
      <p class="hint">{PANEL.shortcutHint}</p>
    </div>
    <div class="line">
      <span>{PANEL.move}</span>
      <p class="hint">{PANEL.moveHint}</p>
      <label class="check"><input type="checkbox" bind:checked={fileWithWords} />{PANEL.withWords}</label>
      {#if fileWithWords}<p class="hint">{PANEL.notEncrypted}</p>{/if}
      <div class="actions">
        <button type="button" class="soft" onclick={exportFile}>{PANEL.exportFile}</button>
        <button type="button" class="soft" onclick={() => fileInput?.click()}>{PANEL.importFile}</button>
        <input type="file" accept=".json,application/json" hidden aria-label={PANEL.pickSettings} bind:this={fileInput} onchange={(e) => void importFile(e.currentTarget)} />
      </div>
      {#if fileNote}<p class="hint" data-warn={fileNote.warn || undefined}>{fileNote.text}</p>{/if}
    </div>
    <div class="line">
      {#if confirmingReset}
        <div class="confirm" role="alert">
          <p>{PANEL.askDefaults}</p>
          <div class="actions">
            <button type="button" class="ghost" {@attach (el) => el.focus()} onclick={() => void closeReset()}>{SHARED.cancel}</button>
            <button type="button" class="danger" onclick={() => void resetAll()}>{PANEL.restore}</button>
          </div>
        </div>
      {:else}
        <button type="button" class="soft reset" bind:this={resetButton} onclick={() => (confirmingReset = true)}>{PANEL.allDefaults}</button>
      {/if}
      <p class="hint">{PANEL.wordsStay}</p>
    </div>
  </section>
</div>

<p class="sr-only" aria-live="polite">{announcement}</p>
