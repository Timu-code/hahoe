<script lang="ts">
  // Logic lives in src/lib/panel.ts, where it is type-checked and tested. This file wires it to the screen.
  import { onMount } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { createDictionaryDetector, detectAll, MaskSession, type Detector, type Span } from '@hahoe/core';
  import { createKoRuleDetector, DEFAULT_TYPES, ko, label, TIERS } from '@hahoe/ko';
  import { loadModelDetector } from '../../lib/model-client';
  import { isOn, keyOf, maskDraft, maskedNote, restoreAnswer, segments, type ModelState } from '../../lib/panel';

  const EXAMPLE = `안녕하세요, 고객지원팀 이서연입니다.
홍길동 고객님(010-1234-5678, gildong.hong@example.com)께서 3월 12일 주문 건의 환불을 요청하셨습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)
배송지: 서울특별시 마포구 독막로 999 3층
홍길동 고객님께 보낼 안내 메일 초안을 써 주세요.`;

  const GROUPS: [string, readonly string[]][] = [
    ['그 자체로 사람을 특정하는 정보', TIERS.tier1],
    ['다른 정보와 합치면 사람을 특정하는 정보', [...TIERS.tier2, 'BRN', 'CUSTOM']],
    ['보통은 개인정보로 보지 않는 정보', TIERS.none],
  ];
  const SOURCE_NAME = { user: '직접 등록', rule: '규칙', model: '모델' } as const;

  const rules = createKoRuleDetector();
  let model: Detector | null = null;
  let modelState = $state<ModelState>('loading');
  let status = $state({ text: '탐지 모델 준비 중 · 그동안 규칙으로 찾습니다', state: 'busy' });

  let source = $state('');
  let dictionary = $state('');
  let answer = $state('');
  /** The text spans were found in. Drawing uses it, never the text box, so offsets cannot slip mid-scan. */
  let scanned = $state('');
  let spans = $state.raw<Span[]>([]);
  let scanning = $state(false);
  const enabled = new SvelteSet<string>(DEFAULT_TYPES);
  const overrides = new SvelteMap<string, boolean>();
  /** Mapping fixed when the masked text is copied */
  let committed = $state.raw(new MaskSession(ko));

  const draft = $derived(maskDraft(scanned, spans, { enabled, overrides }, committed));
  const segs = $derived(segments(scanned, spans, { enabled, overrides }));
  const restored = $derived(restoreAnswer(answer, committed, draft.session));
  const note = $derived(maskedNote(scanning, modelState));

  let maskedBox = $state<HTMLTextAreaElement>();
  let restoredBox = $state<HTMLTextAreaElement>();
  let copied = $state('');

  let runId = 0;
  async function runDetection() {
    const id = ++runId;
    const text = source;
    scanning = true;
    const found = await findSpans(text);
    if (id !== runId) return; // a newer scan has started
    scanned = text;
    spans = found;
    scanning = false;
  }

  /** If the model fails, carry on with the rules and say so. */
  async function findSpans(text: string): Promise<Span[]> {
    if (!text.trim()) return [];
    const base = [createDictionaryDetector(dictionary.split(/[,，\n]/).map((t) => ({ text: t }))), rules];
    if (!model) return detectAll(text, base);
    try {
      return await detectAll(text, [...base, model]);
    } catch (err) {
      console.error(err);
      model = null;
      modelState = 'failed';
      status = { text: '탐지 모델이 멈춰서 규칙으로만 찾습니다', state: 'error' };
      return detectAll(text, base);
    }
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

  function commit() {
    committed = draft.session;
  }

  async function copy(box: HTMLTextAreaElement, which: string) {
    try {
      await navigator.clipboard.writeText(box.value);
    } catch {
      box.select();
      document.execCommand('copy');
    }
    copied = which;
    setTimeout(() => (copied = ''), 1200);
  }

  function reset() {
    committed = new MaskSession(ko);
    overrides.clear();
    answer = '';
  }

  onMount(() => {
    loadModelDetector()
      .then((d) => {
        model = d;
        modelState = 'ready';
        status = { text: '준비됨 · 규칙과 탐지 모델이 이 기기에서 돌아갑니다', state: 'ready' };
        void runDetection();
      })
      .catch((err) => {
        console.error(err);
        modelState = 'failed';
        status = { text: '탐지 모델을 불러오지 못해 규칙으로만 찾습니다', state: 'error' };
      });
  });
</script>

<header class="top">
  <h1>Hahoe</h1>
  <p class="status" role="status" data-state={status.state}>{status.text}</p>
</header>

<section class="pane" aria-labelledby="h-source">
  <div class="pane-head">
    <h2 id="h-source"><span class="step">1</span>원문</h2>
    <div class="actions">
      <button type="button" class="ghost" onclick={() => setSource(EXAMPLE)}>예시</button>
      <button type="button" class="ghost" onclick={() => setSource('')}>지우기</button>
    </div>
  </div>
  <textarea bind:value={source} oninput={onEdit} spellcheck="false" placeholder="AI에게 보낼 글을 붙여넣으세요."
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
              onchange={(e) => (e.currentTarget.checked ? enabled.add(t) : enabled.delete(t))}
            />{label(t)}
          </label>
        {/each}
      {/each}
    </div>
    <label class="field">
      <span>항상 가릴 말 <span class="hint">쉼표로 구분 (예: 프로젝트 이름, 거래처)</span></span>
      <input type="text" bind:value={dictionary} oninput={onEdit} spellcheck="false" autocomplete="off" />
    </label>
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

<section class="pane" aria-labelledby="h-masked">
  <div class="pane-head">
    <h2 id="h-masked"><span class="step">2</span>가린 글</h2>
    <button
      type="button"
      class="primary"
      disabled={scanning}
      onclick={() => {
        commit();
        void copy(maskedBox!, 'masked');
      }}>{copied === 'masked' ? '복사됨' : '복사'}</button
    >
  </div>
  <textarea bind:this={maskedBox} value={draft.masked} readonly aria-busy={scanning} oncopy={commit}></textarea>
  <p class="note" data-warn={note.warn}>{note.text}</p>
</section>

<section class="pane" aria-labelledby="h-answer">
  <div class="pane-head">
    <h2 id="h-answer"><span class="step">3</span>AI 답변</h2>
  </div>
  <textarea bind:value={answer} spellcheck="false" placeholder="AI 답변을 붙여넣으면 원래 값으로 되돌립니다."></textarea>
</section>

<section class="pane" aria-labelledby="h-restored">
  <div class="pane-head">
    <h2 id="h-restored"><span class="step">4</span>되돌린 답변</h2>
    <button type="button" class="primary" onclick={() => void copy(restoredBox!, 'restored')}
      >{copied === 'restored' ? '복사됨' : '복사'}</button
    >
  </div>
  <textarea bind:this={restoredBox} value={restored.text} readonly></textarea>
  <p class="note">{restored.note}</p>
</section>

<section class="pane" aria-labelledby="h-mapping">
  <div class="pane-head">
    <h2 id="h-mapping">대응표</h2>
    <button type="button" class="ghost" onclick={reset}>새로 시작</button>
  </div>
  {#if committed.size > 0}
    <table>
      <thead>
        <tr><th>자리표시자</th><th>원래 값</th><th>종류</th></tr>
      </thead>
      <tbody>
        {#each committed.entries as e (e.tag)}
          <tr><td>{e.tag}</td><td>{e.original}</td><td>{label(e.type)}</td></tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="note">아직 없습니다. 가린 글을 복사하면 여기에 쌓입니다. 패널을 닫으면 사라집니다.</p>
  {/if}
</section>

<footer>
  <p>모든 처리는 이 브라우저 안에서 합니다. 입력한 글은 어디에도 보내지 않습니다.</p>
  <p>탐지 모델(14.7MB)과 실행 파일은 확장 안에 들어 있어서 따로 받지 않습니다.</p>
  <p>모든 개인정보를 찾는다고 보장하지 않습니다. 보내기 전에 가린 글을 한 번 더 확인하세요.</p>
  <p>
    <a href="https://github.com/Timu-code/hahoe" target="_blank" rel="noreferrer">소스 코드</a> ·
    <a href="/third-party-notices.txt" target="_blank">제3자 라이선스</a>
  </p>
</footer>
