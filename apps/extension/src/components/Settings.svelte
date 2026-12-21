<script lang="ts">
  // The settings, the same behind the side panel's gear button and on the options page.
  // Each change is stored at once, and a change made on the other page shows here too.
  import { onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { browser } from 'wxt/browser';
  import { DEFAULT_TYPES, label, LABELS, PARTIAL_HINT, PARTIAL_LABELS, PARTIAL_TYPES, TYPE_GROUPS, TYPE_HINTS } from '@hahoe/ko';
  import { fromSettingsFile, MAX_FILE_BYTES, toSettingsFile } from '../lib/settings-file';
  import { SITES } from '../lib/sites';
  import * as store from '../lib/store';
  import { followChrome } from '../lib/theme';

  /** Heading level of each section: 3 under the side panel's settings heading, 2 on the options page */
  let { level = 3 }: { level?: 2 | 3 } = $props();
  const heading = $derived(`h${level}`);

  const SHOWN_TYPES = TYPE_GROUPS.flatMap(([, types]) => types);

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
  let dictionary = $state('');
  let keepDictionary = $state(false);
  let wordsBox = $state<HTMLInputElement>();
  let typeList = $state<HTMLElement>();
  /** What screen readers hear after a button that changes many settings at once */
  let announcement = $state('');
  let fileWithWords = $state(false);
  let fileInput = $state<HTMLInputElement>();
  /** What came of the last import */
  let fileNote = $state<{ text: string; warn: boolean }>();

  const typesAreDefault = $derived(partial.size === 0 && SHOWN_TYPES.every((t) => enabled.has(t) === DEFAULT_TYPES.has(t)));

  /** Writes started here and not finished. Storage passes through in-between states meanwhile. */
  let writing = 0;
  let loads = 0;

  async function load() {
    const id = ++loads;
    const [off, mask, restore, notices, preview, peek, check, model, types, partly, words, keep] = await Promise.all([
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

  /** Cleared first, so the same message is read again */
  function announce(message: string) {
    announcement = '';
    setTimeout(() => (announcement = message), 100);
  }

  async function resetTypes() {
    for (const t of SHOWN_TYPES) setType(t, DEFAULT_TYPES.has(t));
    for (const t of PARTIAL_TYPES) setPartial(t, false);
    announce('가릴 종류를 기본값으로 되돌렸습니다');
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
    announce('설정을 기본값으로 되돌렸습니다');
  }

  /** Save the settings to a file of the user's choosing, through the browser's own download */
  async function exportFile() {
    const text = toSettingsFile(await store.getSettings(fileWithWords));
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    // The local date, as YYYY-MM-DD
    link.download = `hahoe-settings-${new Date().toLocaleDateString('sv-SE')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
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
      const words = values.dictionary === undefined ? '' : ' 항상 가릴 말도 파일에 있던 것으로 바꿨습니다.';
      fileNote = { text: `${file.name}에서 설정을 가져왔습니다.${words}`, warn: false };
    } else {
      fileNote = { text: `${file.name}은 Hahoe 설정 파일이 아니라서 가져오지 않았습니다.`, warn: true };
    }
    announce(fileNote.text);
  }

  // Chrome lists every extension's shortcuts on one page of its own; Edge and Whale open theirs from this address too
  const openShortcuts = () => void browser.tabs.create({ url: 'chrome://extensions/shortcuts' });

  onMount(() => {
    void load();
    store.onSettingsChange(() => void load());
  });
</script>

<section class="setting" aria-labelledby="settings-sites">
  <svelte:element this={heading} id="settings-sites" class="setting-title" tabindex="-1">켜 둘 사이트</svelte:element>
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
  <p class="hint">끈 사이트에서는 붙여넣은 글과 올린 파일을 가리지 않고, 복사한 글도 되돌리지 않습니다.</p>
</section>

<section class="setting" aria-labelledby="settings-ai">
  <svelte:element this={heading} id="settings-ai" class="setting-title" tabindex="-1">AI 사이트에서</svelte:element>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="auto-mask-hint"
      bind:checked={autoMask}
      onchange={() => void save(store.setSwitch('autoMask', autoMask))}
    />
    <span>붙여넣거나 파일을 올릴 때 자동으로 가리기</span>
  </label>
  <p id="auto-mask-hint" class="hint switch-hint">HWP나 GIF처럼 읽지 못하는 파일은 그대로 올라갑니다.</p>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="preview-hint"
      disabled={!autoMask}
      bind:checked={pastePreview}
      onchange={() => void save(store.setSwitch('pastePreview', pastePreview))}
    />
    <span>넣거나 올리기 전에 가린 글 보기</span>
  </label>
  <p id="preview-hint" class="hint switch-hint">사이트가 글이나 파일을 받기 전에 가린 결과를 보여 줍니다. 넣기, 올리기나 Enter를 눌러야 들어갑니다.</p>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="send-check-hint"
      bind:checked={sendCheck}
      onchange={() => void save(store.setSwitch('sendCheck', sendCheck))}
    />
    <span>보내기 전에 직접 친 글 확인하기</span>
  </label>
  <p id="send-check-hint" class="hint switch-hint">가리지 않은 개인정보가 있으면 보내기 전에 가려서 보낼지 묻습니다.</p>
  <label class="switch">
    <input type="checkbox" bind:checked={autoRestore} onchange={() => void save(store.setSwitch('autoRestore', autoRestore))} />
    <span>복사할 때 원래 값으로 되돌리기</span>
  </label>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="peek-hint"
      bind:checked={placeholderPeek}
      onchange={() => void save(store.setSwitch('placeholderPeek', placeholderPeek))}
    />
    <span>자리표시자에 마우스를 올리면 원래 값 보기</span>
  </label>
  <p id="peek-hint" class="hint switch-hint">자리표시자를 선택해도 보입니다. 화면을 공유할 때는 꺼 두세요.</p>
  <label class="switch">
    <input
      type="checkbox"
      aria-describedby="notices-hint"
      bind:checked={doneNotices}
      onchange={() => void save(store.setSwitch('doneNotices', doneNotices))}
    />
    <span>가리거나 되돌린 뒤 알림 보이기</span>
  </label>
  <p id="notices-hint" class="hint switch-hint">경고와 오류 알림은 꺼도 보입니다.</p>
</section>

<section class="setting" aria-labelledby="settings-model">
  <svelte:element this={heading} id="settings-model" class="setting-title" tabindex="-1">탐지 모델</svelte:element>
  <label class="switch">
    <input type="checkbox" bind:checked={useModel} onchange={() => void save(store.setSwitch('useModel', useModel))} />
    <span>이름과 주소를 탐지 모델로 찾기</span>
  </label>
  <p class="hint">
    {useModel
      ? '전화번호처럼 형식이 정해진 값은 규칙으로, 이름과 주소는 탐지 모델로 찾습니다.'
      : '규칙으로만 찾아서 빠르고 메모리를 덜 쓰지만, 이름과 주소는 대부분 놓칩니다. 보내기 전에 직접 확인하세요.'}
  </p>
</section>

<section class="setting" aria-labelledby="settings-types">
  <svelte:element this={heading} id="settings-types" class="setting-title" tabindex="-1">가릴 종류</svelte:element>
  <div class="types" bind:this={typeList}>
    {#each TYPE_GROUPS as [title, types] (title)}
      <!-- One set of boxes per group, so assistive tech reads the group's name with each box -->
      <fieldset class="type-group">
        <legend>{title}</legend>
        <div class="type-grid">
          {#each types as t (t)}
            <label>
              <input type="checkbox" checked={enabled.has(t)} onchange={(e) => setType(t, e.currentTarget.checked)} />{label(t)}
            </label>
          {/each}
        </div>
        <!-- In view rather than in a tooltip, which touch never shows -->
        <ul class="hint type-hints">
          {#each types.filter((t) => TYPE_HINTS[t]) as t (t)}<li>{label(t)}: {TYPE_HINTS[t]}</li>{/each}
        </ul>
      </fieldset>
    {/each}
    <fieldset class="type-group">
      <legend>일부만 가리기</legend>
      <div class="type-grid wide">
        {#each PARTIAL_TYPES as t (t)}
          <!-- Masking a type in part means nothing while it is not masked -->
          <label>
            <input type="checkbox" checked={partial.has(t)} disabled={!enabled.has(t)} onchange={(e) => setPartial(t, e.currentTarget.checked)} />{PARTIAL_LABELS[t]}
          </label>
        {/each}
      </div>
      <p class="hint">{PARTIAL_HINT}</p>
    </fieldset>
  </div>
  {#if !typesAreDefault}
    <button type="button" class="ghost types-default" onclick={resetTypes}>기본값으로 되돌리기</button>
  {/if}
</section>

<section class="setting" aria-labelledby="settings-words">
  <svelte:element this={heading} id="settings-words" class="setting-title" tabindex="-1">항상 가릴 말</svelte:element>
  <input
    type="text"
    aria-labelledby="settings-words"
    aria-describedby="dictionary-hint"
    placeholder="예: 새벽 프로젝트, 한빛상사"
    bind:this={wordsBox}
    bind:value={dictionary}
    oninput={() => void save(store.setDictionary(dictionary))}
    spellcheck="false"
    autocomplete="off"
  />
  <p id="dictionary-hint" class="hint">쉼표로 나눠 적으면 [비공개1]처럼 가립니다.</p>
  <label class="switch keep">
    <input type="checkbox" bind:checked={keepDictionary} onchange={() => void save(store.setKeepDictionary(keepDictionary, dictionary))} />
    <span>이&nbsp;기기에 저장</span>
  </label>
  <p class="hint">
    {keepDictionary
      ? '브라우저를 닫아도 남습니다. 이 기기의 브라우저 프로필에 암호화하지 않은 채로 저장됩니다.'
      : '브라우저를 닫으면 지워집니다.'}
  </p>
</section>

<section class="setting" aria-labelledby="settings-shortcut">
  <svelte:element this={heading} id="settings-shortcut" class="setting-title" tabindex="-1">단축키</svelte:element>
  <p class="hint">Hahoe를 여는 단축키는 브라우저의 확장 프로그램 단축키 화면에서 정합니다.</p>
  <button type="button" class="ghost setting-action" onclick={openShortcuts}>단축키 정하기</button>
</section>

<section class="setting" aria-labelledby="settings-file">
  <svelte:element this={heading} id="settings-file" class="setting-title" tabindex="-1">설정 옮기기</svelte:element>
  <p class="hint">설정을 파일로 내보내 두면 다른 브라우저나 기기에서 가져올 수 있습니다. 가져오면 지금 설정을 바꿉니다. 어두운 화면은 기기마다 따로 정합니다.</p>
  <label class="check">
    <input type="checkbox" bind:checked={fileWithWords} />항상 가릴 말도 넣기
  </label>
  {#if fileWithWords}
    <p class="hint">파일은 암호화하지 않으니 둘 곳을 조심해서 고르세요.</p>
  {/if}
  <div class="setting-actions">
    <button type="button" class="ghost" onclick={exportFile}>내보내기</button>
    <button type="button" class="ghost" onclick={() => fileInput?.click()}>가져오기</button>
    <input
      type="file"
      accept=".json,application/json"
      hidden
      aria-label="가져올 설정 파일"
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
      <p>켜 둘 사이트, 가릴 종류, 어두운 화면까지 모든 설정을 기본값으로 되돌릴까요?</p>
      <div class="actions">
        <button type="button" class="danger" onclick={() => void resetAll()}>되돌리기</button>
        <button type="button" class="ghost" {@attach (el) => el.focus()} onclick={() => void closeReset()}>취소</button>
      </div>
    </div>
  {:else}
    <button type="button" class="ghost setting-action" bind:this={resetButton} onclick={() => (confirmingReset = true)}>모든 설정을 기본값으로</button>
  {/if}
  <p class="hint">항상 가릴 말은 지우지 않습니다.</p>
</section>

<p class="sr-only" aria-live="polite">{announcement}</p>
