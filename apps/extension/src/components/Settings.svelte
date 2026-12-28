<script lang="ts">
  // The settings, the same behind the side panel's gear button and on the options page.
  // Each change is stored at once, and a change made on the other page shows here too.
  import { onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { browser } from 'wxt/browser';
  import { DEFAULT_TYPES, LABELS, PARTIAL_TYPES } from '@hahoe/ko';
  import { LANGUAGE, languageOf, OFFERED, PANEL, SHARED, textsIn } from '@hahoe/texts';
  import { saveFile } from '@hahoe/ui/files';
  import { KINDS } from '@hahoe/ui/language';
  import { fromSettingsFile, MAX_FILE_BYTES, toSettingsFile } from '../lib/settings-file';
  import { SITES } from '../lib/sites';
  import * as store from '../lib/store';
  import { setLanguageChoice, watchLanguageChoice } from '../lib/language';
  import { followChrome } from '../lib/theme';

  /** Heading level of each section: 3 under the side panel's settings heading, 2 on the options page */
  let { level = 3 }: { level?: 2 | 3 } = $props();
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
  let wordsBox = $state<HTMLInputElement>();
  let typeList = $state<HTMLElement>();
  /** What screen readers hear after a button that changes many settings at once */
  let announcement = $state('');
  let fileWithWords = $state(false);
  let fileInput = $state<HTMLInputElement>();
  /** What came of the last import */
  let fileNote = $state<{ text: string; warn: boolean }>();

  const typesAreDefault = $derived(!standIns && partial.size === 0 && SHOWN_TYPES.every((t) => enabled.has(t) === DEFAULT_TYPES.has(t)));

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
    for (const t of PARTIAL_TYPES) setPartial(t, false);
    setStandIns(false);
    announce(SHARED.typesReset);
    // The button hides itself, so focus goes back to the list it changed
    await tick();
    typeList?.querySelector('input')?.focus();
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
    followChrome();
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
  });
</script>

<section class="setting" aria-labelledby="settings-sites">
  <svelte:element this={heading} id="settings-sites" class="setting-title" tabindex="-1">{PANEL.sites}</svelte:element>
  <div class="site-row">
    {#each SITES as s (s.id)}
      <label class="site">
        <input
          type="checkbox"
          checked={!offSites.has(s.id)}
          onchange={(e) => void save(store.setSiteOn(s.id, e.currentTarget.checked))}
        />{s.name}
      </label>
    {/each}
  </div>
  <p class="hint">{PANEL.sitesHint}</p>
</section>

<section class="setting" aria-labelledby="settings-ai">
  <svelte:element this={heading} id="settings-ai" class="setting-title" tabindex="-1">{PANEL.onSites}</svelte:element>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="auto-mask-hint"
      bind:checked={autoMask}
      onchange={() => void save(store.setSwitch('autoMask', autoMask))}
    />
    <span>{PANEL.autoMask}</span>
  </label>
  <p id="auto-mask-hint" class="hint switch-hint">{PANEL.autoMaskHint}</p>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="preview-hint"
      disabled={!autoMask}
      bind:checked={pastePreview}
      onchange={() => void save(store.setSwitch('pastePreview', pastePreview))}
    />
    <span>{PANEL.showFirst}</span>
  </label>
  <p id="preview-hint" class="hint switch-hint">{PANEL.showFirstHint}</p>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="send-check-hint"
      bind:checked={sendCheck}
      onchange={() => void save(store.setSwitch('sendCheck', sendCheck))}
    />
    <span>{PANEL.checkTyped}</span>
  </label>
  <p id="send-check-hint" class="hint switch-hint">{PANEL.checkTypedHint}</p>
  <label class="switch">
    <input type="checkbox" bind:checked={autoRestore} onchange={() => void save(store.setSwitch('autoRestore', autoRestore))} />
    <span>{PANEL.restoreOnCopy}</span>
  </label>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="peek-hint"
      bind:checked={placeholderPeek}
      onchange={() => void save(store.setSwitch('placeholderPeek', placeholderPeek))}
    />
    <span>{PANEL.peek}</span>
  </label>
  <p id="peek-hint" class="hint switch-hint">{PANEL.peekHint}</p>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="notices-hint"
      bind:checked={doneNotices}
      onchange={() => void save(store.setSwitch('doneNotices', doneNotices))}
    />
    <span>{PANEL.notices}</span>
  </label>
  <p id="notices-hint" class="hint switch-hint">{PANEL.noticesHint}</p>
</section>

<section class="setting" aria-labelledby="settings-model">
  <svelte:element this={heading} id="settings-model" class="setting-title" tabindex="-1">{PANEL.model}</svelte:element>
  <label class="switch">
    <input type="checkbox" bind:checked={useModel} onchange={() => void save(store.setSwitch('useModel', useModel))} />
    <span>{PANEL.useModel}</span>
  </label>
  <p class="hint">
    {useModel
      ? OFFERED ? `${SHARED.howFound} ${PANEL.modelsFrom}` : SHARED.howFound
      : PANEL.rulesHint}
  </p>
</section>

<section class="setting" aria-labelledby="settings-types">
  <svelte:element this={heading} id="settings-types" class="setting-title" tabindex="-1">{PANEL.typesTitle}</svelte:element>
  <div class="types" bind:this={typeList}>
    {#each KINDS.groups as [title, types] (title)}
      <!-- One set of boxes per group, so assistive tech reads the group's name with each box -->
      <fieldset class="type-group">
        <legend>{title}</legend>
        <div class="type-grid">
          {#each types as t (t)}
            <label>
              <input type="checkbox" checked={enabled.has(t)} onchange={(e) => setType(t, e.currentTarget.checked)} />{KINDS.name(t)}
            </label>
          {/each}
        </div>
        <!-- In view rather than in a tooltip, which touch never shows -->
        <ul class="hint type-hints">
          {#each types.filter((t) => KINDS.hints[t]) as t (t)}<li>{KINDS.name(t)}: {KINDS.hints[t]}</li>{/each}
        </ul>
      </fieldset>
    {/each}
    <fieldset class="type-group">
      <legend>{SHARED.partial}</legend>
      <div class="type-grid wide">
        {#each PARTIAL_TYPES as t (t)}
          <!-- Masking a type in part means nothing while it is not masked -->
          <div>
            <label>
              <input type="checkbox" aria-describedby="partial-{t}" checked={partial.has(t)} disabled={!enabled.has(t)} onchange={(e) => setPartial(t, e.currentTarget.checked)} />{KINDS.partial[t]}
            </label>
            <p id="partial-{t}" class="hint">{enabled.has(t) ? KINDS.partialHints[t] : SHARED.kindIsOff}</p>
          </div>
        {/each}
      </div>
    </fieldset>
    <fieldset class="type-group">
      <legend>{SHARED.standIns}</legend>
      <div class="type-grid wide">
        <label>
          <input type="checkbox" checked={standIns} onchange={(e) => setStandIns(e.currentTarget.checked)} />{SHARED.standInsBox}
        </label>
      </div>
      <p class="hint">{SHARED.standInsHint}</p>
    </fieldset>
  </div>
  {#if !typesAreDefault}
    <button type="button" class="ghost types-default" onclick={resetTypes}>{PANEL.defaults}</button>
  {/if}
</section>

<section class="setting" aria-labelledby="settings-words">
  <svelte:element this={heading} id="settings-words" class="setting-title" tabindex="-1">{PANEL.always}</svelte:element>
  <input
    type="text"
    aria-labelledby="settings-words"
    aria-describedby="dictionary-hint"
    placeholder={PANEL.alwaysExample}
    bind:this={wordsBox}
    bind:value={dictionary}
    oninput={() => void save(store.setDictionary(dictionary))}
    spellcheck="false"
    autocomplete="off"
  />
  <p id="dictionary-hint" class="hint">{PANEL.alwaysHint}</p>
  <label class="switch keep">
    <input type="checkbox" bind:checked={keepDictionary} onchange={() => void save(store.setKeepDictionary(keepDictionary, dictionary))} />
    <span>{PANEL.keep}</span>
  </label>
  <p class="hint">
    {keepDictionary
      ? PANEL.kept
      : PANEL.notKept}
  </p>
</section>

<section class="setting" aria-labelledby="settings-shortcut">
  <svelte:element this={heading} id="settings-shortcut" class="setting-title" tabindex="-1">{PANEL.shortcut}</svelte:element>
  <p class="hint">{PANEL.shortcutHint}</p>
  <button type="button" class="ghost setting-action" onclick={openShortcuts}>{PANEL.setShortcut}</button>
</section>

{#if OFFERED}
  <!-- What is said about the change is in the language asked for: whoever asks for it may not read this one -->
  {@const next = languageOf(language)}
  {@const asked = textsIn(next)}
  <section class="setting">
    <label class="setting-title" for="settings-language">{SHARED.language}</label>
    <select id="settings-language" aria-describedby="language-note" bind:value={language} onchange={() => void setLanguageChoice(language)}>
      <option value="">{SHARED.system}</option>
      <option value="ko">한국어</option>
      <option value="en">English</option>
    </select>
    <!-- Still here in the old language: the panel holds a text, so it did not open again by itself (reopenInLanguage) -->
    <p id="language-note" class="hint" role="status" lang={next}>{next === LANGUAGE ? '' : asked.PANEL.languageLater}</p>
    {#if next !== LANGUAGE}
      <button type="button" class="ghost setting-action" lang={next} onclick={() => location.reload()}>{asked.SHARED.languageNow}</button>
    {/if}
  </section>
{/if}

<section class="setting" aria-labelledby="settings-file">
  <svelte:element this={heading} id="settings-file" class="setting-title" tabindex="-1">{PANEL.move}</svelte:element>
  <p class="hint">{PANEL.moveHint}</p>
  <label class="check">
    <input type="checkbox" bind:checked={fileWithWords} />{PANEL.withWords}
  </label>
  {#if fileWithWords}
    <p class="hint">{PANEL.notEncrypted}</p>
  {/if}
  <div class="setting-actions">
    <button type="button" class="ghost" onclick={exportFile}>{PANEL.exportFile}</button>
    <button type="button" class="ghost" onclick={() => fileInput?.click()}>{PANEL.importFile}</button>
    <input
      type="file"
      accept=".json,application/json"
      hidden
      aria-label={PANEL.pickSettings}
      bind:this={fileInput}
      onchange={(e) => void importFile(e.currentTarget)}
    />
  </div>
  {#if fileNote}
    <p class="hint" data-warn={fileNote.warn || undefined}>{fileNote.text}</p>
  {/if}
</section>

<section class="setting setting-reset">
  {#if confirmingReset}
    <div class="confirm" role="alert">
      <p>{PANEL.askDefaults}</p>
      <div class="actions">
        <button type="button" class="ghost" {@attach (el) => el.focus()} onclick={() => void closeReset()}>{SHARED.cancel}</button>
        <button type="button" class="danger" onclick={() => void resetAll()}>{PANEL.restore}</button>
      </div>
    </div>
  {:else}
    <button type="button" class="ghost setting-action" bind:this={resetButton} onclick={() => (confirmingReset = true)}>{PANEL.allDefaults}</button>
  {/if}
  <p class="hint">{PANEL.wordsStay}</p>
</section>

<p class="sr-only" aria-live="polite">{announcement}</p>
