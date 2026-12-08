<script lang="ts">
  // Logic lives in src/lib/panel.ts, where it is type-checked and tested. This file wires it to the screen.
  // Finding runs in the offscreen document and the mapping lives in session storage, both shared with
  // paste masking on AI sites (see src/lib/messages.ts).
  import { onMount } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { browser } from 'wxt/browser';
  import { MaskSession, type Span } from '@hahoe/core';
  import { DEFAULT_TYPES, ko, label, TIERS } from '@hahoe/ko';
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
    type ModelState,
  } from '../../lib/panel';
  import { SITES } from '../../lib/sites';
  import * as store from '../../lib/store';

  const EXAMPLE = `안녕하세요, 고객지원팀 이서연입니다.
홍길동 고객님(010-1234-5678, gildong.hong@example.com)께서 3월 12일 주문 건의 환불을 요청하셨습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)
배송지: 서울특별시 마포구 독막로 999 3층
홍길동 고객님께 보낼 안내 메일 초안을 써 주세요.`;

  const GROUPS: [string, readonly string[]][] = [
    ['그\u00a0자체로 사람을 특정하는 정보', TIERS.tier1],
    ['다른 정보와 합치면 사람을 특정하는 정보', [...TIERS.tier2, 'BRN', 'CUSTOM']],
    ['보통은 개인정보로 보지 않는 정보', TIERS.none],
  ];
  const SOURCE_NAME = { user: '직접 등록', rule: '규칙', model: '모델' } as const;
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
  const note = $derived(maskedNote(scanning, modelState, failed));

  let maskedBox = $state<HTMLTextAreaElement>();
  let restoredBox = $state<HTMLTextAreaElement>();
  let copied = $state('');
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
  }

  /** Asking before the mapping is cleared: answers that use it could no longer be restored */
  let confirmingReset = $state(false);

  async function reset() {
    confirmingReset = false;
    await ask({ type: 'reset' });
    overrides.clear();
    answer = '';
    conflict = false;
  }

  function setType(t: string, on: boolean) {
    if (on) enabled.add(t);
    else enabled.delete(t);
    void store.setEnabledTypes(enabled);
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
    <p class="status" role="status" data-state={status.state}><strong>{status.title}</strong><span>{status.detail}</span></p>
  </div>
  <div class="switches">
    <label class="switch">
      <input type="checkbox" bind:checked={autoMask} onchange={() => void store.setSwitch('autoMask', autoMask)} />
      <span>{SITE_NAMES}에 붙여넣을 때 자동으로 가리기</span>
    </label>
    <label class="switch">
      <input type="checkbox" bind:checked={autoRestore} onchange={() => void store.setSwitch('autoRestore', autoRestore)} />
      <span>그&nbsp;사이트에서 복사할 때 원래 값으로 되돌리기</span>
    </label>
  </div>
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
</header>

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
    <summary>가릴 종류와 항상 가릴 말</summary>
    <div class="types">
      {#each GROUPS as [title, types] (title)}
        <div class="group">{title}</div>
        {#each types as t (t)}
          <label>
            <input
              type="checkbox"
              checked={enabled.has(t)}
              onchange={(e) => setType(t, e.currentTarget.checked)}
            />{label(t)}
          </label>
        {/each}
      {/each}
    </div>
    <label class="field">
      <span>항상 가릴 말 <span class="hint">쉼표로 구분 (예: 프로젝트 이름, 거래처)</span></span>
      <input
        type="text"
        bind:value={dictionary}
        oninput={() => {
          void store.setDictionary(dictionary);
          onEdit();
        }}
        spellcheck="false"
        autocomplete="off"
      />
    </label>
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
  <h3 class="sub">찾은 곳 <span class="count">{spans.length ? `${spans.length}곳 중 ${draft.on}곳 가림` : ''}</span></h3>
  <!-- One line on purpose: the preview keeps white space, so template indentation would show -->
  <div class="preview" aria-live="polite">{#if segs.length === 0}<span class="placeholder">원문을 넣으면 찾은 곳이 여기에 표시됩니다.</span>{/if}{#each segs as seg, i (i)}{#if seg.span === undefined}{seg.text}{:else}{@const s = spans[seg.span]!}<!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role --><mark
          class={seg.on ? 'on' : 'off'}
          data-label={seg.label}
          role="button"
          tabindex="0"
          aria-pressed={seg.on}
          title={`${seg.label} · ${SOURCE_NAME[s.source]} ${Math.round(s.score * 100)}% · 눌러서 ${seg.on ? '가리지 않기' : '가리기'}`}
          onclick={() => toggle(seg.span!)}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggle(seg.span!);
            }
          }}>{seg.text}</mark
        >{/if}{/each}</div>
  <p class="hint">표시된 곳을 누르면 가리기를 끄거나 켭니다. 같은 값은 모두 함께 바뀝니다.</p>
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
      disabled={scanning || failed}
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
<p class="hint lead">{SITE_NAMES}에서 복사하면 저절로 되돌아갑니다. 다른 곳의 답변은 여기에 붙여넣으세요.</p>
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
  <p class="note">{restored.note}</p>
</section>

</div>

<div class="tabpanel" role="tabpanel" id="panel-mapping" aria-labelledby="tab-mapping" hidden={tab !== 'mapping'}>
<section class="pane mine" aria-labelledby="h-mapping">
  <div class="pane-head">
    <h2 id="h-mapping">대응표</h2>
    <button
      type="button"
      class="ghost"
      onclick={() => (committed.size > 0 ? (confirmingReset = true) : void reset())}
      disabled={confirmingReset}>새로 시작</button
    >
  </div>
  {#if confirmingReset}
    <div class="confirm" role="alert">
      <p>대응표를 지울까요? 지우면 이미 받은 답변의 자리표시자를 원래 값으로 되돌릴 수 없습니다.</p>
      <div class="actions">
        <button type="button" class="primary" onclick={() => void reset()}>지우기</button>
        <button type="button" class="ghost" onclick={() => (confirmingReset = false)}>취소</button>
      </div>
    </div>
  {/if}
  <p class="hint">
    대응표는 이&nbsp;브라우저의 메모리에만 둡니다. 브라우저를 닫거나 Hahoe가 업데이트되면 사라지고, 그&nbsp;전에 받은 답변은 되돌릴 수
    없습니다.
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
  <dl class="notes">
    <dt>보내는 것</dt>
    <dd>없습니다. 모든 처리는 이 브라우저 안에서 합니다.</dd>
    <dt>받는 것</dt>
    <dd>없습니다. 탐지 모델(14.7MB)과 실행 파일은 확장 안에 들어 있습니다.</dd>
    <dt>파일</dt>
    <dd>문서나 이미지 파일은 가리지 않습니다. 붙여넣거나 끌어다 놓으면 그대로 올라갑니다.</dd>
    <dt>한계</dt>
    <dd>모든 개인정보를 찾는다고 보장하지 않습니다. 보내기 전에 가린 글을 한 번 더 확인하세요.</dd>
  </dl>
  <p class="links">
    <a href="https://github.com/Timu-code/hahoe" target="_blank" rel="noreferrer">소스 코드</a>
    <a href="/third-party-notices.txt" target="_blank">제3자 라이선스</a>
  </p>
</footer>
</div>
