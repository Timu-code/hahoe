<script lang="ts">
  // Logic lives in src/lib/panel.ts, where it is type-checked and tested. This file wires it to the screen.
  // Finding runs in the offscreen document and the mapping lives in session storage, both shared with
  // paste masking on AI sites (see src/lib/messages.ts).
  import { onMount, tick } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { browser } from 'wxt/browser';
  import { MaskSession, type Span } from '@hahoe/core';
  import { DEFAULT_TYPES, ko, label, TYPE_GROUPS, TYPE_HINTS } from '@hahoe/ko';
  import { ask, type ModelStatus } from '../../lib/messages';
  import {
    COPY_CONFLICT,
    isOn,
    keyOf,
    maskDraft,
    maskedNote,
    modelStatus,
    restoreAnswer,
    segments,
    spanTitle,
    stepMark,
    type ModelState,
  } from '../../lib/panel';
  import { SITES } from '../../lib/sites';
  import * as store from '../../lib/store';

  const EXAMPLE = `안녕하세요, 고객지원팀 이서연입니다.
홍길동 고객님(010-1234-5678, gildong.hong@example.com)께서 3월 12일 주문 건의 환불을 요청하셨습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)
배송지: 서울특별시 마포구 독막로 999 3층
홍길동 고객님께 보낼 안내 메일 초안을 써 주세요.`;

  const SHOWN_TYPES = TYPE_GROUPS.flatMap(([, types]) => types);
  const SITE_NAMES = SITES.map((s) => s.name).join(', ');
  /** The panel is narrow, so its three jobs each get a tab instead of one long page */
  const TABS = [
    { id: 'mask', label: '가리기' },
    { id: 'restore', label: '되돌리기' },
    { id: 'mapping', label: '대응표' },
  ] as const;
  type Tab = (typeof TABS)[number]['id'];
  let tab = $state<Tab>('mask');

  /** Arrow keys, Home and End move between tabs, as in other tab lists */
  function onTabKey(e: KeyboardEvent) {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    tab = TABS[(next + TABS.length) % TABS.length]!.id;
    document.getElementById(`tab-${tab}`)?.focus();
  }
  /** This panel's scans replace each other, but never another panel's or a paste's */
  const channel = crypto.randomUUID();

  let modelState = $state<ModelState>('loading');
  const status = $derived(modelStatus(modelState));
  let tipDismissed = $state(false);

  let source = $state('');
  let dictionary = $state('');
  let keepDictionary = $state(false);
  let answer = $state('');
  let autoMask = $state(true);
  let autoRestore = $state(true);
  /** The text spans were found in. Drawing uses it, never the text box, so offsets cannot slip mid-scan. */
  let scanned = $state('');
  let spans = $state.raw<Span[]>([]);
  let scanning = $state(false);
  let failed = $state(false);
  const enabled = new SvelteSet<string>(DEFAULT_TYPES);
  const overrides = new SvelteMap<string, boolean>();
  /** The stored mapping, shared with paste masking on AI sites */
  let committed = $state.raw(new MaskSession(ko));

  const draft = $derived(maskDraft(scanned, spans, { enabled, overrides }, committed));
  const segs = $derived(segments(scanned, spans, { enabled, overrides }));
  const restored = $derived(restoreAnswer(answer, committed, draft.session));
  const note = $derived(maskedNote(scanning, modelState, failed, !source.trim()));

  let maskedBox = $state<HTMLTextAreaElement>();
  let restoredBox = $state<HTMLTextAreaElement>();
  let copied = $state('');
  /** What screen readers hear after an action that only changes a button for a moment */
  let announcement = $state('');
  let resetButton: HTMLButtonElement | undefined = $state();
  let conflict = $state(false);

  /** A later answer never takes a model state back to loading */
  function setModel(next: ModelState) {
    if (next !== 'loading') modelState = next;
  }

  let runId = 0;
  async function runDetection() {
    const id = ++runId;
    const text = source;
    scanning = true;
    try {
      const r = text.trim() ? await ask({ type: 'detect', text, dictionary, channel }) : { spans: [], model: modelState };
      if (id !== runId || r.spans === null) return; // a newer scan has started
      setModel(r.model);
      scanned = text;
      spans = r.spans;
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
    scanning = true;
    clearTimeout(timer);
    timer = setTimeout(() => void runDetection(), 200);
  }

  function setSource(text: string) {
    source = text;
    void runDetection();
  }

  /** The found value that holds the preview's one stop in the tab order */
  let rove = $state(0);
  const roving = $derived(segs.some((s) => s.span === rove) ? rove : segs.find((s) => s.span !== undefined)?.span);

  function toggle(i: number) {
    const s = spans[i];
    if (s) overrides.set(keyOf(scanned, s), !isOn(scanned, s, { enabled, overrides }));
  }

  /** Store this text's placeholders. Answers the masked text as stored, which the copy must match. */
  async function commit(): Promise<string> {
    const chosen = spans.filter((s) => isOn(scanned, s, { enabled, overrides }));
    const { masked } = await ask({ type: 'commit', text: scanned, spans: chosen });
    return masked;
  }

  async function copyMasked() {
    const masked = await commit();
    conflict = false;
    await copy(masked, maskedBox!, 'masked');
  }

  /** Copied by hand: the text is already on the clipboard, so only say if it no longer matches */
  async function onManualCopy() {
    const shown = draft.masked;
    conflict = (await commit()) !== shown;
  }

  async function copy(text: string, box: HTMLTextAreaElement, which: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      box.value = text;
      box.select();
      document.execCommand('copy');
    }
    copied = which;
    setTimeout(() => (copied = ''), 1200);
    announce(which === 'masked' ? '가린 글을 복사했습니다' : '되돌린 답변을 복사했습니다');
  }

  /** Cleared first, so the same message is read again */
  function announce(message: string) {
    announcement = '';
    setTimeout(() => (announcement = message), 100);
  }

  /** Asking before the mapping is cleared: answers that use it could no longer be restored */
  let confirmingReset = $state(false);

  async function reset() {
    const asked = confirmingReset;
    confirmingReset = false;
    await ask({ type: 'reset' });
    overrides.clear();
    answer = '';
    conflict = false;
    if (asked) {
      announce('대응표를 지웠습니다');
      await tick();
      resetButton?.focus();
    }
  }

  /** The question took focus, so it goes back to the button that asked it */
  async function cancelReset() {
    confirmingReset = false;
    await tick();
    resetButton?.focus();
  }

  function setType(t: string, on: boolean) {
    if (on) enabled.add(t);
    else enabled.delete(t);
    void store.setEnabledTypes(enabled);
  }

  /** The closed options still say what they hold, and the way back to the defaults shows once they differ */
  const typesOn = $derived(SHOWN_TYPES.filter((t) => enabled.has(t)).length);
  const wordCount = $derived(dictionary.split(/[,，\n]/).filter((w) => w.trim()).length);
  const typesAreDefault = $derived(SHOWN_TYPES.every((t) => enabled.has(t) === DEFAULT_TYPES.has(t)));
  let typeList = $state<HTMLElement>();

  async function resetTypes() {
    for (const t of SHOWN_TYPES) setType(t, DEFAULT_TYPES.has(t));
    announce('가릴 종류를 기본값으로 되돌렸습니다');
    // The button hides itself, so focus goes back to the list it changed
    await tick();
    typeList?.querySelector('input')?.focus();
  }

  onMount(() => {
    browser.runtime.onMessage.addListener((msg: unknown) => {
      if ((msg as ModelStatus | null)?.type !== 'model-status') return;
      modelState = (msg as ModelStatus).model;
      if (modelState === 'ready' && source.trim()) void runDetection();
    });
    store.onMappingChange((s) => (committed = s));
    void Promise.all([
      store.getMapping(),
      store.getDictionary(),
      store.getEnabledTypes(),
      store.getSwitch('autoMask'),
      store.getSwitch('autoRestore'),
      store.getKeepDictionary(),
    ]).then(
      ([mapping, words, types, mask, restore, keep]) => {
        keepDictionary = keep;
        committed = mapping;
        dictionary = words;
        enabled.clear();
        for (const t of types) enabled.add(t);
        // No box for the words always masked any more, so a choice stored before cannot hide them
        enabled.add('CUSTOM');
        autoMask = mask;
        autoRestore = restore;
      },
    );
    ask({ type: 'warmup' }).then(
      (r) => setModel(r.model),
      (err: unknown) => {
        console.error(err);
        modelState = 'failed';
      },
    );
  });
</script>

<header class="top">
  <div class="brand">
    <div class="brand-row">
      <h1>
        <svg class="logo" viewBox="0 0 64 64" aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#1d2754" />
          <path d="M32 6C43 6 50 13 50 24c0 7-2 12-4 16-3 4-8 5-14 5s-11-1-14-5c-2-4-4-9-4-16C14 13 21 6 32 6z" fill="#d9a13b" />
          <path d="M18 18.5q5-5 11-1M35 17.5q6-4 11 1" fill="none" stroke="#1d2754" stroke-width="3.4" stroke-linecap="round" />
          <path d="M20 26q4-4 8 0M36 26q4-4 8 0" fill="none" stroke="#1d2754" stroke-width="2.6" stroke-linecap="round" />
          <path d="M21.5 32.5h21q-2.5 8-10.5 8t-10.5-8z" fill="#1d2754" />
          <path d="M19.5 47.5q12.5 4 25 0-2.5 9-12.5 9t-12.5-9z" fill="#d9a13b" />
        </svg>
        Hahoe <span class="ko" lang="ko">하회</span>
      </h1>
      <a
        class="icon-button"
        href="https://github.com/Timu-code/hahoe"
        target="_blank"
        rel="noreferrer"
        aria-label="GitHub에서 소스 코드 보기"
        title="GitHub에서 소스 코드 보기"
        ><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" /></svg></a
      >
    </div>
    <!-- The state in a few words; what it means for finding is in the tip, on hover, focus or a tap.
         Escape hides the tip until it is pointed at or focused again (WCAG 1.4.13). -->
    <div
      class="status-wrap"
      data-dismissed={tipDismissed || undefined}
      onmouseleave={() => (tipDismissed = false)}
      onfocusout={() => (tipDismissed = false)}
    >
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <p class="status" role="status" data-state={status.state} tabindex="0" aria-describedby="status-tip">
        <strong>{status.title}</strong><svg class="status-info" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M8 7.25v3.5M8 5.1v.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
      </p>
      <p class="status-tip" id="status-tip" role="tooltip">{status.detail}</p>
    </div>
  </div>
  <div class="switches" role="group" aria-labelledby="h-sites">
    <p class="switches-label" id="h-sites">{SITE_NAMES}에서</p>
    <label class="switch">
      <input type="checkbox" bind:checked={autoMask} onchange={() => void store.setSwitch('autoMask', autoMask)} />
      <span>붙여넣을 때 자동으로 가리기</span>
    </label>
    <label class="switch">
      <input type="checkbox" bind:checked={autoRestore} onchange={() => void store.setSwitch('autoRestore', autoRestore)} />
      <span>복사할 때 원래 값으로 되돌리기</span>
    </label>
  </div>
</header>
<!-- Out of the header, so the tabs stay at the top while the panel scrolls -->
<div class="tabs" role="tablist" aria-label="패널 화면">
  {#each TABS as t (t.id)}
    <button
      type="button"
      role="tab"
      id={`tab-${t.id}`}
      aria-controls={`panel-${t.id}`}
      aria-selected={tab === t.id}
      tabindex={tab === t.id ? 0 : -1}
      onclick={() => (tab = t.id)}
      onkeydown={onTabKey}
      >{t.label}{#if t.id === 'mapping' && committed.size > 0}{' '}<span class="count">{committed.size}</span>{/if}</button
    >
  {/each}
</div>

<div class="tabpanel" role="tabpanel" id="panel-mask" aria-labelledby="tab-mask" hidden={tab !== 'mask'}>

<section class="pane mine" aria-labelledby="h-source">
  <div class="pane-head">
    <h2 id="h-source"><span class="step">1</span>원문</h2>
    <div class="actions">
      <button type="button" class="ghost" onclick={() => setSource(EXAMPLE)}>예시</button>
      <button type="button" class="ghost" onclick={() => setSource('')}>지우기</button>
    </div>
  </div>
  <textarea class="source" bind:value={source} oninput={onEdit} aria-labelledby="h-source" spellcheck="false" placeholder="AI에게 보낼 글을 붙여넣으세요."
  ></textarea>
  <details class="options">
    <summary>
      가릴 종류와 항상 가릴 말
      <span class="summary-meta">{wordCount ? `${typesOn}종류와 말 ${wordCount}개 가림` : `${typesOn}종류 가림`}</span>
    </summary>
    <div class="types" bind:this={typeList}>
      {#each TYPE_GROUPS as [title, types] (title)}
        <!-- One set of boxes per group, so assistive tech reads the group's name with each box -->
        <fieldset class="type-group">
          <legend>{title}</legend>
          <div class="type-grid">
            {#each types as t (t)}
              <label title={TYPE_HINTS[t]}>
                <input
                  type="checkbox"
                  checked={enabled.has(t)}
                  onchange={(e) => setType(t, e.currentTarget.checked)}
                />{label(t)}
              </label>
            {/each}
          </div>
        </fieldset>
      {/each}
    </div>
    {#if !typesAreDefault}
      <button type="button" class="ghost types-default" onclick={resetTypes}>기본값으로 되돌리기</button>
    {/if}
    <label class="field">
      <span>항상 가릴 말</span>
      <input
        type="text"
        placeholder="예: 새벽 프로젝트, 한빛상사"
        aria-describedby="dictionary-hint"
        bind:value={dictionary}
        oninput={() => {
          void store.setDictionary(dictionary);
          onEdit();
        }}
        spellcheck="false"
        autocomplete="off"
      />
    </label>
    <p id="dictionary-hint" class="hint">쉼표로 나눠 적으면 [비공개1]처럼 가립니다.</p>
    <label class="switch keep">
      <input
        type="checkbox"
        bind:checked={keepDictionary}
        onchange={() => void store.setKeepDictionary(keepDictionary, dictionary)}
      />
      <span>이&nbsp;기기에 저장</span>
    </label>
    <p class="hint">
      {keepDictionary
        ? '브라우저를 닫아도 남습니다. 이\u00a0기기의 브라우저 프로필에 암호화하지 않은 채로 저장됩니다.'
        : '브라우저를 닫으면 지워집니다.'}
    </p>
  </details>
  <h3 class="sub" id="h-found">찾은 곳 <span class="count" aria-live="polite">{spans.length ? `${spans.length}곳 중 ${draft.on}곳 가림` : ''}</span></h3>
  <!-- One line on purpose: the preview keeps white space, so template indentation would show -->
  <div class="preview" role="group" aria-labelledby="h-found" aria-describedby="preview-hint">{#if segs.length === 0}<span class="placeholder">원문을 넣으면 찾은 곳이 여기에 표시됩니다.</span>{/if}{#each segs as seg, i (i)}{#if seg.span === undefined}{seg.text}{:else}{@const s = spans[seg.span]!}<!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role --><mark
          class={seg.on ? 'on' : 'off'}
          data-label={seg.label}
          role="button"
          tabindex={seg.span === roving ? 0 : -1}
          aria-pressed={seg.on}
          title={spanTitle(seg.label, s.source, s.score, seg.on)}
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
          }}>{seg.text}</mark
        >{/if}{/each}</div>
  {#if spans.length}
    <p class="hint" id="preview-hint"><span class="hint-pointer">표시된 곳을 누르면 가리기를 끄거나 켭니다.</span><span class="hint-keys">Enter로 가리기를 끄거나 켜고, 화살표 키로 옆 값으로 옮깁니다.</span> 같은 값은 모두 함께 바뀝니다.</p>
  {/if}
</section>

<section class="pane ai" aria-labelledby="h-masked">
  <p class="side">
    <svg class="side-mark" viewBox="12 4 40 54" aria-hidden="true">
      <path d="M32 6C43 6 50 13 50 24c0 7-2 12-4 16-3 4-8 5-14 5s-11-1-14-5c-2-4-4-9-4-16C14 13 21 6 32 6z" fill="#d9a13b" />
      <path d="M18 18.5q5-5 11-1M35 17.5q6-4 11 1" fill="none" stroke="#1d2754" stroke-width="3.4" stroke-linecap="round" />
      <path d="M20 26q4-4 8 0M36 26q4-4 8 0" fill="none" stroke="#1d2754" stroke-width="2.6" stroke-linecap="round" />
      <path d="M21.5 32.5h21q-2.5 8-10.5 8t-10.5-8z" fill="#1d2754" />
      <path d="M19.5 47.5q12.5 4 25 0-2.5 9-12.5 9t-12.5-9z" fill="#d9a13b" />
    </svg>
    <strong>AI가 보는 글</strong><span>자리표시자만 오가고, 원래 값은 이&nbsp;브라우저에 남습니다</span>
  </p>
  <div class="pane-head">
    <h2 id="h-masked"><span class="step">2</span>가린 글</h2>
    <button
      type="button"
      class="primary"
      aria-describedby="h-masked"
      disabled={scanning || failed || !draft.masked}
      onclick={() => void copyMasked()}>{copied === 'masked' ? '복사됨' : '복사'}</button
    >
  </div>
  <textarea
    bind:this={maskedBox}
    value={draft.masked}
    readonly
    aria-labelledby="h-masked"
    aria-busy={scanning}
    oncopy={() => void onManualCopy()}
    placeholder={"원문을 넣으면 이렇게 가린 글이 나옵니다.\n\n[이름1] 고객님([전화1])께서 환불을 요청하셨습니다."}
  ></textarea>
  <p class="note" data-warn={note.warn || conflict}>{conflict ? COPY_CONFLICT : note.text}</p>
</section>

</div>

<div class="tabpanel" role="tabpanel" id="panel-restore" aria-labelledby="tab-restore" hidden={tab !== 'restore'}>
<p class="hint lead">
  {autoRestore
    ? `${SITE_NAMES}에서 복사하면 저절로 되돌아갑니다. 다른 곳의 답변은 여기에 붙여넣으세요.`
    : '복사할 때 되돌리기가 꺼져 있습니다. AI 답변을 여기에 붙여넣으세요.'}
</p>
<section class="pane ai" aria-labelledby="h-answer">
  <div class="pane-head">
    <h2 id="h-answer"><span class="step">3</span>AI 답변</h2>
  </div>
  <textarea bind:value={answer} aria-labelledby="h-answer" spellcheck="false" placeholder="AI 답변을 붙여넣으면 원래 값으로 되돌립니다."></textarea>
</section>

<section class="pane mine" aria-labelledby="h-restored">
  <div class="pane-head">
    <h2 id="h-restored"><span class="step">4</span>되돌린 답변</h2>
    <button
      type="button"
      class="primary"
      aria-describedby="h-restored"
      disabled={!restored.text}
      onclick={() => void copy(restored.text, restoredBox!, 'restored')}
      >{copied === 'restored' ? '복사됨' : '복사'}</button
    >
  </div>
  <textarea
    bind:this={restoredBox}
    value={restored.text}
    readonly
    aria-labelledby="h-restored"
    placeholder="AI 답변을 넣으면 원래 값으로 되돌린 글이 여기에 나옵니다."
  ></textarea>
  <p class="note" data-warn={restored.warn}>{restored.note}</p>
</section>

</div>

<div class="tabpanel" role="tabpanel" id="panel-mapping" aria-labelledby="tab-mapping" hidden={tab !== 'mapping'}>
<section class="pane mine" aria-labelledby="h-mapping">
  <div class="pane-head">
    <h2 id="h-mapping">대응표</h2>
    <button
      type="button"
      class="ghost"
      bind:this={resetButton}
      onclick={() => (committed.size > 0 ? (confirmingReset = true) : void reset())}
      disabled={confirmingReset}>새로 시작</button
    >
  </div>
  {#if confirmingReset}
    <div class="confirm" role="alert">
      <p>대응표를 지울까요? 지우면 이미 받은 답변의 자리표시자를 원래 값으로 되돌릴 수 없습니다.</p>
      <div class="actions">
        <button type="button" class="primary" onclick={() => void reset()}>지우기</button>
        <button type="button" class="ghost" {@attach (el) => el.focus()} onclick={() => void cancelReset()}>취소</button>
      </div>
    </div>
  {/if}
  <p class="hint">
    대응표는 이&nbsp;브라우저의 메모리에만 있습니다. 브라우저를 닫거나 Hahoe가 업데이트되면 사라지니, 받은 답변은 그&nbsp;전에
    되돌려 두세요.
  </p>
  {#if committed.size > 0}
    <table>
      <thead>
        <tr><th>자리표시자</th><th>원래 값</th></tr>
      </thead>
      <tbody>
        {#each committed.entries as e (e.tag)}
          <tr><td><span class="tag">{e.tag}</span></td><td>{e.original}</td></tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="note">아직 없습니다. 가린 글을 복사하거나 AI 사이트에 붙여넣으면 여기에 쌓입니다.</p>
  {/if}
</section>
<footer>
  <p>
    <strong>입력한 글은 어디에도 보내지 않습니다</strong>
    모든 처리는 이&nbsp;브라우저 안에서 합니다.
  </p>
  <p>
    <strong>따로 내려받는 것이 없습니다</strong>
    탐지&nbsp;모델(14.7MB)과 실행&nbsp;파일이 확장 안에 들어 있습니다.
  </p>
  <p>
    <strong>파일은 가리지 않습니다</strong>
    문서나 이미지 파일을 붙여넣거나 끌어다 놓으면 그대로 올라갑니다.
  </p>
  <p>
    <strong>모든 개인정보를 찾는다고 보장하지 않습니다</strong>
    보내기 전에 가린 글을 한&nbsp;번&nbsp;더 확인하세요.
  </p>
  <p class="colophon">
    <a href="https://timu-code.github.io/hahoe/privacy.html" target="_blank" rel="noreferrer">개인정보처리방침</a>
    <a href="/third-party-notices.txt" target="_blank">제3자 라이선스</a>
  </p>
</footer>
</div>

<svelte:document
  onkeydown={(e) => {
    if (e.key === 'Escape' && document.querySelector('.status-wrap:hover, .status-wrap:focus-within')) tipDismissed = true;
  }}
/>
<p class="sr-only" aria-live="polite">{announcement}</p>
