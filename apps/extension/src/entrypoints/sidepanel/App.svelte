<script lang="ts">
  // Logic lives in src/lib/panel.ts, where it is type-checked and tested. This file wires it to the screen.
  // Finding runs in the offscreen document and the mapping lives in session storage, both shared with
  // paste masking on AI sites (see src/lib/messages.ts).
  import { onMount, tick } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { browser } from 'wxt/browser';
  import { MaskSession, type Span } from '@hahoe/core';
  import { DEFAULT_TYPES } from '@hahoe/ko';
  import { LANGUAGE, PANEL, SHARED } from '@hahoe/texts';
  import { inParts, languagesFor } from '@hahoe/ui/detectors';
  import { restoreAiFile, saveFile } from '@hahoe/ui/files';
  import { KINDS, PACK } from '@hahoe/ui/language';
  import { keyOf, linkTwins, spanTitle, stepMark } from '@hahoe/ui/marks';
  import { MODELS_OFF, stateOf, type ModelStates } from '@hahoe/ui/models';
  import { BRING_BACK_MS, cheer, drop, glide } from '@hahoe/ui/motion';
  import Settings from '../../components/Settings.svelte';
  import ThemeButton from '../../components/ThemeButton.svelte';
  import { ask, type ModelStatus } from '../../lib/messages';
  import {
    copyConflict,
    isOn,
    mappingRows,
    maskDraft,
    maskedNote,
    missedWord,
    modelStatus,
    restoreAnswer,
    segments,
    withWord,
  } from '../../lib/panel';
  import { SITES } from '../../lib/sites';
  import { reopenInLanguage } from '../../lib/language';
  import * as lockFile from '../../lib/mapping-file';
  import * as store from '../../lib/store';

  const SHOWN_TYPES = KINDS.groups.flatMap(([, types]) => types);
  /**
   * The four steps of a round trip, with the mapping between going out and coming back. The panel is narrow,
   * so only the one at hand is open, and it takes the height the others leave: a long text scrolls inside
   * it, and the copy buttons, which sit beside the step titles, stay in view.
   */
  type Step = 'source' | 'masked' | 'mapping' | 'answer' | 'restored';
  let step = $state<Step>('source');

  /** The steps slide to their new places when another one opens */
  let main = $state<HTMLElement>();
  let settle = () => {};
  $effect.pre(() => {
    void step;
    settle = main ? glide(main.children) : () => {};
  });
  $effect(() => {
    void step;
    settle();
  });

  /** Open a step and go to it, for a button or a paste whose own place is now closed */
  async function go(to: Step) {
    step = to;
    await tick();
    document.getElementById(`step-${to}`)?.focus();
  }

  /** Whether a paste replaces all there is, so the next step can open by itself */
  let pastingAll = false;
  function onBeforeInput(e: InputEvent & { currentTarget: HTMLTextAreaElement }) {
    const box = e.currentTarget;
    pastingAll = e.inputType === 'insertFromPaste' && box.selectionStart === 0 && box.selectionEnd === box.value.length;
  }
  /** This panel's scans replace each other, but never another panel's or a paste's */
  const channel = crypto.randomUUID();

  let source = $state('');
  let models = $state.raw<ModelStates>({});
  /** The languages of this text, and how far finding in it is */
  const needed = $derived(languagesFor(source, LANGUAGE));
  const modelState = $derived(stateOf(models, needed));
  const status = $derived(modelStatus(modelState, needed.includes('en') && stateOf(models, ['en']) === modelState));
  let tipDismissed = $state(false);

  let dictionary = $state('');
  let answer = $state('');
  let autoRestore = $state(true);
  const offSites = new SvelteSet<string>();
  /** The sites where copies are restored by themselves, for the note above the answer box */
  const restoringOn = $derived(autoRestore ? SITES.filter((s) => !offSites.has(s.id)).map((s) => s.name) : []);
  /** The text spans were found in. Drawing uses it, never the text box, so offsets cannot slip mid-scan. */
  let scanned = $state('');
  let detected = $state.raw<Span[]>([]);
  let scanning = $state(false);
  let failed = $state(false);
  const enabled = new SvelteSet<string>(DEFAULT_TYPES);
  const overrides = new SvelteMap<string, boolean>();
  const partial = new SvelteSet<string>();
  let standIns = $state(false);
  /** The stored mapping, shared with paste masking on AI sites */
  let committed = $state.raw(new MaskSession(PACK));
  /** The last change added values to it */
  let grew = $state(false);

  const spans = $derived(inParts(scanned, detected, partial));
  const draft = $derived(maskDraft(scanned, spans, { enabled, overrides, partial, standIns }, committed));
  /** Nothing is shown of a text that is still to be scanned, so it cannot be copied before it is masked */
  const current = $derived(source === scanned);
  const segs = $derived(current ? segments(scanned, spans, draft.spans) : []);
  const restored = $derived(restoreAnswer(answer, committed, draft.session));
  const note = $derived(maskedNote(scanning, modelState, failed, !source.trim()));

  let maskedView = $state<HTMLElement>();
  /** The masked text on screen was copied, so the AI's answer is what comes next */
  let sent = $state(false);
  /** A piece of the masked text the user selected, offered as a word to mask from now on */
  let picked = $state('');
  /** The note about the file restored last, under the AI answer. Editing the answer clears it. */
  let fileNote = $state<{ note: string; warn: boolean } | null>(null);
  let restoreInput = $state<HTMLInputElement>();
  /** Whether a file is being dragged over the answer box */
  let dropping = $state(false);
  let copied = $state('');
  /** What screen readers hear after an action that only changes a button for a moment */
  let announcement = $state('');
  let resetButton: HTMLButtonElement | undefined = $state();
  /** Why the copied text could not be restored later: its placeholders are not in the mapping, or not the same */
  let conflict = $state('');

  /** An answer may be older than the news that a model got on, so it never takes one back to loading */
  function learn(answered: ModelStates) {
    models = { ...models, ...Object.fromEntries(Object.entries(answered).filter(([, state]) => state !== 'loading')) };
  }

  let runId = 0;
  async function runDetection() {
    const id = ++runId;
    const text = source;
    scanning = true;
    sent = false;
    try {
      const r = text.trim() ? await ask({ type: 'detect', text, dictionary, channel }) : { spans: [], models };
      if (id !== runId || r.spans === null) return; // a newer scan has started
      learn(r.models);
      scanned = text;
      detected = r.spans;
      failed = false;
    } catch (err) {
      if (id !== runId) return;
      console.error(err);
      failed = true;
    }
    scanning = false;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  function onEdit() {
    // A scan under way is of the text before this edit, so its result no longer counts
    runId++;
    scanning = true;
    notCopied = '';
    clearTimeout(timer);
    timer = setTimeout(() => void runDetection(), 200);
  }

  function setSource(text: string) {
    source = text;
    notCopied = '';
    void runDetection();
  }

  function onSelect() {
    const s = document.getSelection();
    const inside = s?.rangeCount && maskedView?.contains(s.anchorNode) && maskedView.contains(s.focusNode);
    picked = inside && current && !scanning ? missedWord(s.toString(), scanned, spans) : '';
  }

  async function addWord() {
    const word = picked;
    document.getSelection()?.removeAllRanges();
    picked = '';
    await store.setDictionary(withWord(dictionary, word)); // the change finds it in this text, too
    announce(SHARED.alwaysAdded(word));
  }

  /** The found value that holds the masked text's one stop in the tab order */
  let rove = $state(0);
  const roving = $derived(segs.some((s) => s.span === rove) ? rove : segs.find((s) => s.span !== undefined)?.span);

  function toggle(i: number) {
    const s = spans[i];
    if (s) overrides.set(keyOf(scanned, s), !isOn(scanned, s, { enabled, overrides }));
    sent = false;
  }

  /** Store this text's placeholders. Answers the masked text as stored, which the copy must match. */
  async function commit(): Promise<string> {
    const chosen = spans.filter((s) => isOn(scanned, s, { enabled, overrides }));
    const { masked } = await ask({ type: 'commit', text: scanned, spans: chosen });
    return masked;
  }

  /** The background script did not answer, so what was asked for did not happen. Say so. */
  function notStored(err: unknown) {
    console.error(err);
    conflict = PANEL.notStored;
    step = 'masked'; // where the note is
    announce(conflict);
  }

  async function copyMasked() {
    let masked: string;
    try {
      masked = await commit();
    } catch (err) {
      return notStored(err);
    }
    conflict = '';
    sent = await copy(masked, 'masked');
  }

  /** Copied by hand: the text is already on the clipboard, so only say if it no longer matches */
  async function onManualCopy() {
    const shown = draft.masked;
    notCopied = '';
    try {
      conflict = (await commit()) !== shown ? copyConflict() : '';
    } catch (err) {
      notStored(err);
    }
  }

  /** Closed, the step with the masked text still says that its note has a warning */
  const toCheck = $derived(step !== 'masked' && (note.warn || !!conflict));

  /** The step whose text the browser would not copy: what was copied before is still on the clipboard */
  let notCopied = $state('');
  const COPY_FAILED = SHARED.copyFailed;

  async function copy(text: string, which: 'masked' | 'restored'): Promise<boolean> {
    notCopied = '';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const focused = document.activeElement as HTMLElement | null;
      const box = Object.assign(document.createElement('textarea'), { className: 'sr-only', value: text });
      document.body.append(box);
      box.select();
      const ok = document.execCommand('copy');
      box.remove();
      focused?.focus();
      if (!ok) {
        notCopied = which;
        copied = '';
        step = which; // where the note is
        announce(COPY_FAILED);
        return false;
      }
    }
    copied = which;
    void tick().then(() => cheer(main?.querySelector('.copied'), main?.querySelectorAll(which === 'masked' ? 'mark.on' : '.value')));
    setTimeout(() => (copied = ''), 1200);
    announce(which === 'masked' ? SHARED.maskedCopied : SHARED.restoredCopied);
    return true;
  }

  /** Save a copy of a file the AI made with the original values back, and say how that went */
  async function restoreFile(file: File) {
    // Before the first copy, with the draft mapping shown on screen, as in the answer box
    const r = await restoreAiFile(file, committed.size > 0 ? committed : draft.session);
    if (r.file) saveFile(r.file);
    fileNote = { note: r.note, warn: r.warn };
    step = 'answer';
    announce(r.note);
  }

  /** Cleared first, so the same message is read again */
  function announce(message: string) {
    announcement = '';
    setTimeout(() => (announcement = message), 100);
  }

  /** Asking before all is cleared: answers that use the mapping could no longer be restored */
  let confirmingReset = $state(false);
  /** The mapping could not be cleared: the question stays open and says so */
  let resetFailed = $state(false);

  /** Clears all but the mapping. A new piece of state that shows any of the text goes here too. */
  function clearTexts() {
    overrides.clear();
    setSource('');
    scanned = '';
    detected = [];
    answer = '';
    fileNote = null;
    conflict = '';
    sent = false;
  }

  /** What starting over took away, held for a moment so it can be brought back, until something new comes in */
  let gone: { mapping: ReturnType<MaskSession['toMapping']>; source: string; answer: string; overrides: [string, boolean][] } | null = $state.raw(null);
  $effect(() => {
    if (!gone) return;
    if (source || answer) return void (gone = null);
    const timer = setTimeout(() => (gone = null), BRING_BACK_MS);
    return () => clearTimeout(timer);
  });

  async function bringBack() {
    if (!gone) return;
    const was = gone;
    gone = null;
    for (const [key, on] of was.overrides) overrides.set(key, on);
    setSource(was.source);
    answer = was.answer;
    let back = true;
    try {
      // Beside what an AI site may have added since
      back = (await ask({ type: 'adopt', mapping: was.mapping, replace: false })).clashes === 0;
    } catch (err) {
      console.error(err);
      back = false;
    }
    if (!back) lockNote = PANEL.notBroughtBack;
    announce(back ? SHARED.broughtBack : PANEL.notBroughtBack);
    await go(back && was.source ? 'masked' : 'mapping');
  }

  /** Starts over, as on the web page: the text, the mapping and the answer all go */
  async function reset() {
    resetFailed = false;
    // A mapping file being opened is not taken in after this
    if (locking && locking.do !== 'save') {
      locking = null;
      lockPassword = lockError = '';
    }
    const fall = drop(main?.querySelectorAll('.tile') ?? []);
    const was = { mapping: committed.toMapping(), source, answer, overrides: [...overrides] };
    // The text first, so nothing is left to copy, which would put its values in the mapping again
    clearTexts();
    try {
      await ask({ type: 'reset' });
    } catch (err) {
      console.error(err);
      resetFailed = true;
      return;
    }
    confirmingReset = false;
    fall();
    gone = was;
    announce(SHARED.cleared);
    await go('source');
  }

  /** The question took focus, so it goes back to the button that asked it */
  async function cancelReset() {
    confirmingReset = resetFailed = false;
    await tick();
    resetButton?.focus();
  }

  /** The mapping saved to a file locked with a password, and taken back (#60) */
  let locking: lockFile.LockAsk | null = $state.raw(null);
  let lockPassword = $state('');
  let lockAgain = $state('');
  let lockError = $state('');
  let lockBusy = $state(false);
  let lockNote = $state('');
  let lockPicker: HTMLInputElement | undefined = $state();
  let importButton: HTMLButtonElement | undefined = $state();

  function askLock(next: lockFile.LockAsk) {
    locking = next;
    lockPassword = lockAgain = lockError = lockNote = '';
  }

  async function closeLock(note = '') {
    locking = null;
    lockPassword = lockAgain = '';
    lockNote = note;
    if (note) announce(note);
    await tick();
    importButton?.focus();
  }

  async function pickLocked(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const r = await lockFile.picked(file);
    if ('note' in r) lockNote = r.note;
    else askLock(r.ask);
  }

  async function submitLock(e: SubmitEvent) {
    e.preventDefault();
    if (!locking || lockBusy) return;
    lockBusy = true;
    const asked = locking;
    try {
      const r = await lockFile.answer(asked, lockPassword, lockAgain, {
        mapping: () => committed.toMapping(),
        stopped: () => locking !== asked,
        adopt: (mapping, replace) => ask({ type: 'adopt', mapping, replace }),
        save: (name, text) => saveFile({ name, type: 'application/json', bytes: new TextEncoder().encode(text) }),
      });
      if (!r || locking !== asked) return;
      if ('error' in r) lockError = r.error;
      else if ('next' in r) askLock(r.next);
      else {
        // Starting over with the file also clears the text, as 새로 시작 does
        if (asked.do === 'replace') clearTexts();
        await closeLock(r.done);
      }
    } catch (err) {
      console.error(err);
      if (locking === asked) lockError = PANEL.notTakenIn;
    } finally {
      lockBusy = false;
    }
  }

  /** What the settings mask, said under the source text, so a changed setting is not out of sight */
  const typesOn = $derived(SHOWN_TYPES.filter((t) => enabled.has(t)).length);
  const wordCount = $derived(dictionary.split(/[,，\n]/).filter((w) => w.trim()).length);

  /** The settings take the place of the steps; the gear button opens and closes them */
  let settingsOpen = $state(false);
  let gearButton = $state<HTMLButtonElement>();

  /** Open the settings at one section (by its id), or at their heading */
  async function openSettings(at = 'h-settings') {
    settingsOpen = true;
    await tick();
    const target = document.getElementById(at);
    target?.scrollIntoView({ block: 'start' });
    target?.focus();
  }

  async function closeSettings() {
    settingsOpen = false;
    await tick();
    gearButton?.focus();
  }

  /** The settings this panel uses, as stored: the settings view changes them, here or on the options page */
  let choiceLoads = 0;
  async function loadChoices() {
    const id = ++choiceLoads;
    const [words, types, restore, off, partly, madeUp] = await Promise.all([
      store.getDictionary(),
      store.getEnabledTypes(),
      store.getSwitch('autoRestore'),
      store.getOffSites(),
      store.getPartialTypes(),
      store.getSwitch('standIns'),
    ]);
    if (id !== choiceLoads) return; // a later load has started
    autoRestore = restore;
    offSites.clear();
    for (const id of off) offSites.add(id);
    const wordsChanged = words !== dictionary;
    dictionary = words;
    enabled.clear();
    for (const t of types) enabled.add(t);
    // No box for the words always masked any more, so a choice stored before cannot hide them
    enabled.add('CUSTOM');
    partial.clear();
    for (const t of partly) partial.add(t);
    standIns = madeUp;
    if (wordsChanged && source.trim()) onEdit();
  }

  onMount(() => {
    reopenInLanguage(() => (source.trim() !== '' && source !== PANEL.example) || answer.trim() !== '');
    linkTwins();
    browser.runtime.onMessage.addListener((msg: unknown) => {
      if ((msg as ModelStatus | null)?.type !== 'model-status') return;
      const before = models;
      // A new offscreen document knows only the models it was asked for so far. The others are as they were until a text needs them.
      models = { ...before, ...(msg as ModelStatus).models };
      const more = needed.some((l) => models[l] === 'ready' && before[l] !== 'ready');
      if (more && source.trim()) void runDetection();
    });
    store.onMappingChange((s) => {
      grew = s.size > committed.size;
      committed = s;
    });
    void store.getMapping().then((mapping) => (committed = mapping));
    void loadChoices();
    store.onSettingsChange(() => void loadChoices());
    // Turning the model on or off replaces the document that runs it (see the background script),
    // and what was found before is found again with the new setting
    store.onSwitchChange('useModel', (on) => {
      models = on ? {} : MODELS_OFF;
      ask({ type: 'warmup' }).then(
        (r) => {
          learn(r.models);
          if (source.trim()) void runDetection();
        },
        (err: unknown) => console.error(err),
      );
    });
    ask({ type: 'warmup' }).then(
      (r) => learn(r.models),
      (err: unknown) => {
        console.error(err);
        models = { ko: 'failed', en: 'failed' };
      },
    );
  });
</script>

{#snippet title(id: Step, name: string, n?: number)}
  <h2 id={`h-${id}`}>
    <button type="button" class="step-title" aria-expanded={step === id} aria-controls={`step-${id}`} onclick={() => (step = id)}
      >{#if n}<span class="step-n">{n}</span>{/if}{name}</button
    >
  </h2>
{/snippet}

<header class="top">
  <h1 class="wordmark"><span class="bracket" aria-hidden="true">[</span><span lang="ko">하회</span><span class="bracket" aria-hidden="true">]</span> <span class="latin">Hahoe</span></h1>
  <a
    class="icon-button"
    href="https://github.com/Timu-code/hahoe"
    target="_blank"
    rel="noreferrer"
    aria-label={PANEL.sourceCode}
    title={PANEL.sourceCode}
    ><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" /></svg></a
  >
  <ThemeButton />
  <button
    type="button"
    class="icon-button gear"
    aria-label={SHARED.settings}
    title={SHARED.settings}
    aria-expanded={settingsOpen}
    aria-controls="settings"
    bind:this={gearButton}
    onclick={() => (settingsOpen ? closeSettings() : openSettings())}
    ><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"
      ><path
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="round"
        d="M8.3 4.1L8.7 1.9L11.3 1.9L11.7 4.1L13.0 4.7L14.8 3.4L16.6 5.2L15.3 7.0L15.9 8.3L18.1 8.7L18.1 11.3L15.9 11.7L15.3 13.0L16.6 14.8L14.8 16.6L13.0 15.3L11.7 15.9L11.3 18.1L8.7 18.1L8.3 15.9L7.0 15.3L5.2 16.6L3.4 14.8L4.7 13.0L4.1 11.7L1.9 11.3L1.9 8.7L4.1 8.3L4.7 7.0L3.4 5.2L5.2 3.4L7.0 4.7z"
      /><circle cx="10" cy="10" r="2.4" fill="none" stroke="currentColor" stroke-width="1.5" /></svg
    ></button
  >
</header>

{#if settingsOpen}
  <!-- Escape goes back, as from any view laid over another. The keys come from the controls inside. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <section id="settings" class="settings-view" aria-labelledby="h-settings" onkeydown={(e) => e.key === 'Escape' && closeSettings()}>
    <div class="settings-head">
      <button type="button" class="icon-button" aria-label={PANEL.back} title={PANEL.back} onclick={closeSettings}
        ><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"
          ><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg
        ></button
      >
      <h2 id="h-settings" tabindex="-1">{SHARED.settings}</h2>
    </div>
    <Settings level={3} />
    <footer>
      <p>
        <strong>{PANEL.nothingSent}</strong>
        {PANEL.nothingSentWhy}
      </p>
      <p>
        <strong>{PANEL.downloads}</strong>
        {PANEL.downloadsWhy}
      </p>
      <p>
        <strong>{PANEL.filesToo}</strong>
        {PANEL.filesTooWhy}
      </p>
      <p>
        <strong>{PANEL.noPromise}</strong>
        {PANEL.noPromiseWhy}
      </p>
      <p class="colophon">
        <a href="https://timu-code.github.io/hahoe/privacy.html" target="_blank" rel="noreferrer">{PANEL.privacy}</a>
        <a href="/third-party-notices.txt" target="_blank">{PANEL.licenses}</a>
        <a href="https://github.com/Timu-code/hahoe/issues/new/choose" target="_blank" rel="noreferrer">{PANEL.report}</a>
      </p>
    </footer>
  </section>
{/if}

<main class="steps" hidden={settingsOpen} bind:this={main}>
  <section class="step" data-open={step === 'source' || undefined} aria-labelledby="h-source">
    <div class="step-head">
      {@render title('source', PANEL.source, 1)}
      {#if step === 'source'}
        <div class="actions">
          {#if gone}
            <button type="button" class="ghost undo" onclick={() => void bringBack()}>{SHARED.bringBack}</button>
          {:else}
            <button type="button" class="ghost" onclick={() => setSource(PANEL.example)}>{SHARED.example}</button>
            <button type="button" class="ghost" disabled={!source} onclick={() => setSource('')}>{PANEL.clear}</button>
          {/if}
        </div>
      {/if}
    </div>
    <div class="step-body" id="step-source" tabindex="-1" hidden={step !== 'source'}>
      <!-- Every box with personal data has autocomplete="off", so the browser keeps no copy of the text -->
      <textarea
        autocomplete="off"
        bind:value={source}
        onbeforeinput={onBeforeInput}
        oninput={() => {
          onEdit();
          if (pastingAll) void go('masked');
          pastingAll = false;
        }}
        aria-labelledby="h-source"
        spellcheck="false"
        placeholder={PANEL.pasteSource}
      ></textarea>
      <div class="step-foot">
        <p class="choices">
          {wordCount ? PANEL.typesAndWords(typesOn, wordCount) : PANEL.types(typesOn)}
          <button type="button" class="link" onclick={() => openSettings('settings-types')}>{PANEL.change}</button>
        </p>
        <button type="button" class="primary" disabled={!source.trim()} onclick={() => void go('masked')}>{PANEL.mask}</button>
      </div>
    </div>
  </section>

  <section class="step ai" data-open={step === 'masked' || undefined} aria-labelledby="h-masked">
    <div class="step-head">
      {@render title('masked', PANEL.masked, 2)}
      <!-- Closed, the step still says that its note has a warning -->
      <span class="count" id="count-masked" aria-live="polite" data-warn={toCheck || undefined}
        >{toCheck ? PANEL.toCheck : segs.length && spans.length ? SHARED.maskedOf(spans.length, draft.spans.length) : ''}</span
      >
      <button
        type="button"
        class={[step === 'masked' && !sent ? 'primary' : 'soft', { copied: copied === 'masked' }]}
        aria-describedby="h-masked count-masked"
        disabled={scanning || failed || !draft.masked}
        onclick={() => void copyMasked()}>{copied === 'masked' ? SHARED.copied : SHARED.copy}</button
      >
    </div>
    <div class="step-body" id="step-masked" tabindex="-1" hidden={step !== 'masked'}>
      <!-- One line on purpose: the view keeps white space, so template indentation would show -->
      <div class="view" role="group" aria-labelledby="h-masked" aria-describedby="preview-hint" aria-busy={scanning} bind:this={maskedView} oncopy={() => void onManualCopy()}>{#if segs.length === 0}<span class="placeholder">{source.trim() ? (failed ? '' : PANEL.finding) : PANEL.maskedEmpty}</span>{/if}{#each segs as seg, i (i)}{#if seg.span === undefined}{seg.text}{:else}{@const s = spans[seg.span]!}<!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role --><mark
            class={seg.on ? 'on' : 'off'}
            data-twin={scanned.slice(s.start, s.end)}
            role="button"
            tabindex={seg.span === roving ? 0 : -1}
            aria-pressed={seg.on}
            title={spanTitle(seg.value!, seg.label!, s.source, s.score, seg.on!)}
            onclick={() => toggle(seg.span!)}
            onfocus={() => (rove = seg.span!)}
            onkeydown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggle(seg.span!);
                return;
              }
              const next = stepMark(e.currentTarget.parentElement!, e.currentTarget, e.key);
              if (next) {
                e.preventDefault();
                next.focus();
              }
            }}>{#if seg.on && seg.text.startsWith('[')}<i>{seg.text.slice(0, 1)}</i>{seg.text.slice(1, -1)}<i>{seg.text.slice(-1)}</i>{:else}{seg.text}{/if}</mark
          >{/if}{/each}</div>
      <p class="note" data-warn={note.warn || !!conflict || notCopied === 'masked'}>{notCopied === 'masked' ? `${COPY_FAILED} ` : ''}{conflict ? conflict : notCopied === 'masked' && !note.warn ? '' : note.text}</p>
      {#if spans.length}
        <p class="hint" id="preview-hint"><span class="hint-pointer">{PANEL.clickHint}</span><span class="hint-keys">{PANEL.keysHint}</span></p>
      {/if}
      <div class="step-foot">
        <!-- Pressing the button must not clear the selection before the click -->
        {#if picked}<button type="button" class="add" onpointerdown={(e) => e.preventDefault()} onclick={() => void addWord()}>{SHARED.alwaysMask(picked)}</button>{/if}
        <button type="button" class={sent ? 'primary next' : 'ghost next'} onclick={() => void go('answer')}>{PANEL.toAnswer}</button>
      </div>
    </div>
  </section>

  <section class="step mapping" data-open={step === 'mapping' || undefined} aria-labelledby="h-mapping">
    <div class="step-head">
      {@render title('mapping', SHARED.mapping)}
      {#if committed.size > 0}{#key committed.size}<span class="badge" class:more={grew}>{committed.size}<span class="sr-only">{PANEL.countUnit}</span></span>{/key}{/if}
      {#if step === 'mapping'}
        <button
          type="button"
          class="ghost"
          bind:this={resetButton}
          onclick={() => (confirmingReset = true)}
          disabled={confirmingReset || !(committed.size > 0 || source || answer || fileNote)}>{PANEL.startOver}</button
        >
      {/if}
    </div>
    <div class="step-body" id="step-mapping" tabindex="-1" hidden={step !== 'mapping'}>
      {#if confirmingReset}
        <div class="confirm" role="alert">
          <p>{resetFailed ? PANEL.notCleared : PANEL.askStartOver}</p>
          <div class="actions">
            <button type="button" class="ghost" {@attach (el) => el.focus()} onclick={() => void cancelReset()}>{SHARED.cancel}</button>
            <button type="button" class="danger" onclick={() => void reset()}>{PANEL.clear}</button>
          </div>
        </div>
      {/if}
      {#if locking}
        <form class="confirm lock" onsubmit={(e) => void submitLock(e)} onkeydown={(e) => e.key === 'Escape' && !lockBusy && void closeLock()}>
          <p>{lockFile.lockText(locking)}</p>
          {#if locking.do !== 'replace'}
            <label for="lock-password">{PANEL.password}</label>
            <input type="password" id="lock-password" bind:value={lockPassword} autocomplete={locking.do === 'save' ? 'new-password' : 'current-password'} {@attach (el) => el.focus()} />
            {#if locking.do === 'save'}
              <label for="lock-again">{PANEL.passwordAgain}</label>
              <input type="password" id="lock-again" bind:value={lockAgain} autocomplete="new-password" />
            {/if}
          {/if}
          {#if lockError}<p class="lock-error" role="alert">{lockError}</p>{/if}
          <div class="actions">
            <button type="button" class="ghost" disabled={lockBusy} onclick={() => void closeLock()}>{SHARED.cancel}</button>
            <button type="submit" class={locking.do === 'replace' ? 'danger' : 'primary'} disabled={lockBusy}>{lockFile.lockButton(locking)}</button>
          </div>
        </form>
      {/if}
      {#if committed.size > 0}
        <ul class="shelf">
          {#each mappingRows(committed, standIns) as e (e.tag)}
            <li class="tile"><span>{e.original}</span> <small>{e.tag}</small></li>
          {/each}
        </ul>
      {:else}
        <p class="note">{PANEL.mappingEmpty}</p>
      {/if}
      <div class="lock-actions">
        <button type="button" class="ghost" title={committed.size === 0 ? SHARED.nothingToSave : undefined} disabled={committed.size === 0 || !!locking} onclick={() => askLock({ do: 'save' })}>{PANEL.exportFile}</button>
        <button type="button" class="ghost" bind:this={importButton} disabled={!!locking} onclick={() => ((lockNote = ''), lockPicker?.click())}>{PANEL.importFile}</button>
        <input type="file" accept=".json,application/json" hidden aria-label={PANEL.pickMapping} bind:this={lockPicker} onchange={(e) => void pickLocked(e.currentTarget)} />
        <p class="note" aria-live="polite">{lockNote}</p>
      </div>
      <p class="hint">
        {PANEL.mappingHint}
      </p>
    </div>
  </section>

  <!-- A file dropped on the answer is restored like one picked with the button -->
  <section
    class="step ai"
    data-open={step === 'answer' || undefined}
    data-drop={dropping ? SHARED.dropHere : undefined}
    aria-labelledby="h-answer"
    ondragover={(e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dropping = true;
    }}
    ondragleave={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) dropping = false;
    }}
    ondrop={(e) => {
      dropping = false;
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      e.preventDefault();
      void restoreFile(file);
    }}
  >
    <div class="step-head">
      {@render title('answer', SHARED.aiAnswer, 3)}
      {#if step === 'answer'}
        <button
          type="button"
          class="ghost"
          title={PANEL.restoreFileTip}
          onclick={() => restoreInput?.click()}>{PANEL.restoreFile}</button
        >
      {/if}
      <input
        type="file"
        hidden
        bind:this={restoreInput}
        onchange={(e) => {
          const file = e.currentTarget.files?.[0];
          // So the same file can be restored again
          e.currentTarget.value = '';
          if (file) void restoreFile(file);
        }}
      />
    </div>
    <div class="step-body" id="step-answer" tabindex="-1" hidden={step !== 'answer'}>
      <textarea
        bind:value={answer}
        autocomplete="off"
        aria-labelledby="h-answer"
        spellcheck="false"
        placeholder={PANEL.pasteAnswer}
        onbeforeinput={onBeforeInput}
        oninput={() => {
          fileNote = null;
          notCopied = '';
          if (pastingAll) void go('restored');
          pastingAll = false;
        }}
      ></textarea>
      {#if fileNote}<p class="note" data-warn={fileNote.warn}>{fileNote.note}</p>{/if}
      <p class="hint">
        {restoringOn.length
          ? PANEL.restoresItself(restoringOn.join(', '))
          : PANEL.restoreOff}
      </p>
      <div class="step-foot">
        <button type="button" class="primary next" disabled={!answer.trim()} onclick={() => void go('restored')}>{PANEL.restore}</button>
      </div>
    </div>
  </section>

  <section class="step" data-open={step === 'restored' || undefined} aria-labelledby="h-restored">
    <div class="step-head">
      {@render title('restored', SHARED.restoredAnswer, 4)}
      <span class="count" id="count-restored" aria-live="polite" data-warn={restored.warn || undefined}
        >{restored.count ? PANEL.restoredCount(restored.count, restored.warn) : restored.warn ? PANEL.notRestored : ''}</span
      >
      <button
        type="button"
        class={[step === 'restored' ? 'primary' : 'soft', { copied: copied === 'restored' }]}
        aria-describedby="h-restored count-restored"
        disabled={!restored.text}
        onclick={() => void copy(restored.text, 'restored')}>{copied === 'restored' ? SHARED.copied : SHARED.copy}</button
      >
    </div>
    <div class="step-body" id="step-restored" tabindex="-1" hidden={step !== 'restored'}>
      <div class="view" role="group" aria-labelledby="h-restored">{#if !answer}<span class="placeholder">{PANEL.restoredEmpty}</span>{/if}{#each restored.parts as part, i (i)}{#if part.value === undefined}{part.text}{:else}<span class="value" data-twin={part.value}>{part.value}</span>{#if part.text !== part.value}<u>{part.text.slice(part.value.length)}</u>{/if}{/if}{/each}</div>
      <p class="note" data-warn={restored.warn || notCopied === 'restored'}>{notCopied === 'restored' ? `${COPY_FAILED} ` : ''}{restored.note}</p>
      <div class="step-foot">
        <button
          type="button"
          class="ghost next"
          disabled={!answer}
          onclick={() => {
            answer = '';
            fileNote = null;
            notCopied = '';
            void go('answer');
          }}>{PANEL.newAnswer}</button
        >
      </div>
    </div>
  </section>
</main>

<!-- The state in a few words; what it means for finding is in the tip, on hover, focus or a tap.
     Escape hides the tip until it is pointed at or focused again (WCAG 1.4.13). -->
<div class="state">
  <div
    class="status-wrap"
    data-dismissed={tipDismissed || undefined}
    onmouseleave={() => (tipDismissed = false)}
    onfocusout={() => (tipDismissed = false)}
  >
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <p class="status" role="status" data-state={status.state} tabindex="0" aria-describedby="status-tip">
      {status.title}<svg class="status-info" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M8 7.25v3.5M8 5.1v.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
    </p>
    <p class="status-tip" id="status-tip" role="tooltip">{status.detail}</p>
  </div>
  <p>{PANEL.stays}</p>
</div>

<svelte:document
  onselectionchange={onSelect}
  onkeydown={(e) => {
    if (e.key === 'Escape' && document.querySelector('.status-wrap:hover, .status-wrap:focus-within')) tipDismissed = true;
  }}
/>
<p class="sr-only" aria-live="polite">{announcement}</p>
