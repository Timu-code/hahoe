<script lang="ts">
  // The settings, the same behind the side panel's gear button and on the options page.
  // Each change is stored at once, and a change made on the other page shows here too.
  import { onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { browser } from 'wxt/browser';
  import { DEFAULT_TYPES, label, TYPE_GROUPS, TYPE_HINTS } from '@hahoe/ko';
  import { SITES } from '../lib/sites';
  import * as store from '../lib/store';

  /** Heading level of each section: 3 under the side panel's settings heading, 2 on the options page */
  let { level = 3 }: { level?: 2 | 3 } = $props();
  const heading = $derived(`h${level}`);

  const SHOWN_TYPES = TYPE_GROUPS.flatMap(([, types]) => types);

  const offSites = new SvelteSet<string>();
  let autoMask = $state(true);
  let autoRestore = $state(true);
  let doneNotices = $state(true);
  let useModel = $state(true);
  const enabled = new SvelteSet<string>(DEFAULT_TYPES);
  let dictionary = $state('');
  let keepDictionary = $state(false);
  let wordsBox = $state<HTMLInputElement>();
  let typeList = $state<HTMLElement>();
  /** What screen readers hear after a button that changes many settings at once */
  let announcement = $state('');

  const typesAreDefault = $derived(SHOWN_TYPES.every((t) => enabled.has(t) === DEFAULT_TYPES.has(t)));

  /** Writes started here and not finished. Storage passes through in-between states meanwhile. */
  let writing = 0;
  let loads = 0;

  async function load() {
    const id = ++loads;
    const [off, mask, restore, notices, model, types, words, keep] = await Promise.all([
      store.getOffSites(),
      store.getSwitch('autoMask'),
      store.getSwitch('autoRestore'),
      store.getSwitch('doneNotices'),
      store.getSwitch('useModel'),
      store.getEnabledTypes(),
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
    useModel = model;
    enabled.clear();
    for (const t of types) enabled.add(t);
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

  /** Cleared first, so the same message is read again */
  function announce(message: string) {
    announcement = '';
    setTimeout(() => (announcement = message), 100);
  }

  async function resetTypes() {
    for (const t of SHOWN_TYPES) setType(t, DEFAULT_TYPES.has(t));
    announce('가릴 종류를 기본값으로 되돌렸습니다');
    // The button hides itself, so focus goes back to the list it changed
    await tick();
    typeList?.querySelector('input')?.focus();
  }

  async function resetAll() {
    await save(store.resetSettings());
    announce('설정을 기본값으로 되돌렸습니다');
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
  <p class="hint">끈 사이트에서는 붙여넣은 글을 가리지 않고, 복사한 글도 되돌리지 않습니다.</p>
</section>

<section class="setting" aria-labelledby="settings-ai">
  <svelte:element this={heading} id="settings-ai" class="setting-title" tabindex="-1">AI 사이트에서</svelte:element>
  <label class="switch">
    <input type="checkbox" bind:checked={autoMask} onchange={() => void save(store.setSwitch('autoMask', autoMask))} />
    <span>붙여넣을 때 자동으로 가리기</span>
  </label>
  <label class="switch">
    <input type="checkbox" bind:checked={autoRestore} onchange={() => void save(store.setSwitch('autoRestore', autoRestore))} />
    <span>복사할 때 원래 값으로 되돌리기</span>
  </label>
  <label class="switch">
    <input type="checkbox" bind:checked={doneNotices} onchange={() => void save(store.setSwitch('doneNotices', doneNotices))} />
    <span>가리거나 되돌린 뒤 알림 보이기</span>
  </label>
  <p class="hint">경고와 오류 알림은 꺼도 보입니다.</p>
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
      : '규칙으로만 찾아서 빠르고 메모리를 덜 쓰지만, 이름과 주소는 찾지 않습니다. 보내기 전에 직접 확인하세요.'}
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
            <label title={TYPE_HINTS[t]}>
              <input type="checkbox" checked={enabled.has(t)} onchange={(e) => setType(t, e.currentTarget.checked)} />{label(t)}
            </label>
          {/each}
        </div>
      </fieldset>
    {/each}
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

<section class="setting setting-reset">
  <button type="button" class="ghost setting-action" onclick={resetAll}>모든 설정을 기본값으로</button>
  <p class="hint">항상 가릴 말은 지우지 않습니다.</p>
</section>

<p class="sr-only" aria-live="polite">{announcement}</p>
