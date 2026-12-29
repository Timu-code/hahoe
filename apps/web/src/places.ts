/**
 * The tabs over the tool: the same conversation on an AI site with the extension, and in any app with the
 * Windows program. Both are only drawn, each with an example of its own and with the placeholders Hahoe writes.
 */
import { MaskSession, restorations } from '@hahoe/core';
import { PAGE, PROGRAM, SITE } from '@hahoe/texts';
import { PACK } from '@hahoe/ui/language';
import { placeholderParts } from '@hahoe/ui/marks';
import { calm, flyIn, placeOf, pop } from '@hahoe/ui/motion';

const byId = (id: string) => document.getElementById(id)!;

/** The keys go down one after another, as fingers would press them */
export function press(keys: Element | null | undefined) {
  if (calm() || !keys) return;
  const all = [...keys.querySelectorAll('kbd')];
  all.forEach((key, i) => {
    setTimeout(() => key.classList.add('down'), i * 110);
    setTimeout(() => key.classList.remove('down'), all.length * 110 + 260);
  });
}

type Cut = { start: number; end: number; value: string; text: string; rest?: string };

/** A text with some of its places in an element of their own, which knows the value it stands for */
function written(text: string, cuts: readonly Cut[], name: string): Node[] {
  const nodes: Node[] = [];
  let pos = 0;
  for (const cut of cuts) {
    const el = Object.assign(document.createElement('span'), { className: name });
    el.append(...(name === 'tag' ? placeholderParts(cut.text) : [cut.text]));
    el.dataset.twin = cut.value;
    nodes.push(document.createTextNode(text.slice(pos, cut.start)), el);
    if (cut.rest) nodes.push(document.createTextNode(cut.rest));
    pos = cut.end;
  }
  nodes.push(document.createTextNode(text.slice(pos)));
  return nodes;
}

/** Every place where one of the words stands in a text, with the value each word stands for */
function find(text: string, words: ReadonlyMap<string, string>): Cut[] {
  const cuts: Cut[] = [];
  for (const [word, value] of words) {
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) cuts.push({ start: at, end: at + word.length, value, text: word });
  }
  return cuts.sort((a, b) => a.start - b.start);
}

function conversation({ text: own, values: kinds, answer: answerWith }: typeof PAGE.onChrome) {
  const session = new MaskSession(PACK);
  const tags = new Map(kinds.map(([value, type]) => [value, session.tagFor(value, type)]));
  const values = new Map([...tags.keys()].map((value) => [value, value]));
  const originals = new Map([...tags].map(([value, tag]) => [tag, value]));
  const sent = find(own, values).reduceRight((text, cut) => text.slice(0, cut.start) + tags.get(cut.value)! + text.slice(cut.end), own);
  const answer = answerWith([...tags.values()]);
  const back = restorations(answer, session).found.map((r) => ({ start: r.start, end: r.end, value: r.value, text: r.value, rest: r.text.slice(r.value.length) }));
  return {
    tags,
    count: { masked: find(own, values).length, restored: back.length },
    own: () => written(own, find(own, values), 'plain'),
    sent: () => written(sent, find(sent, originals), 'tag'),
    answer: () => written(answer, find(answer, originals), 'tag'),
    restored: () => written(answer, back, 'value'),
  };
}

export function setUpPlaces() {
  const list = byId('places');
  const tabs = [...list.children] as HTMLButtonElement[];
  const panels = tabs.map((tab) => byId(tab.getAttribute('aria-controls')!));
  const state = document.querySelector<HTMLElement>('.state')!;
  panels[0]!.setAttribute('role', 'tabpanel');
  panels[0]!.setAttribute('aria-labelledby', tabs[0]!.id);

  const talks = new Map(panels.slice(1).map((panel) => [panel as Element, conversation(panel.id === 'on-windows' ? PAGE.onWindows : PAGE.onChrome)]));
  const part = (panel: Element, name: string) => panel.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  for (const panel of panels.slice(1)) {
    const program = panel.id === 'on-windows';
    const talk = talks.get(panel)!;
    // The keys the visitor pastes and copies with
    if (/^Mac/.test(navigator.platform)) for (const key of panel.querySelectorAll('.command')) key.textContent = '⌘';
    part(panel, 'answer').append(...talk.answer());
    part(panel, 'masked-note').textContent = program ? PROGRAM.pasted(talk.count.masked) : SITE.masked(talk.count.masked);
    part(panel, 'restored-note').textContent = program ? PROGRAM.restored(talk.count.restored) : SITE.copyRestored(talk.count.restored);
    for (const [value, tag] of talk.tags) {
      const row = document.createElement('li');
      row.className = 'tile';
      const written = document.createElement('small');
      written.append(...placeholderParts(tag));
      row.append(Object.assign(document.createElement('span'), { className: 'tile-value', textContent: value }), written);
      row.dataset.twin = value;
      part(panel, 'pairs').append(row);
    }
    // Whoever the answer goes to has the conversation in the messenger
    if (program) part(panel, 'to').textContent = [...talk.tags.keys()][0]!;
    panel.querySelector('.again')!.addEventListener('click', () => play(panel));
  }

  let timers: ReturnType<typeof setTimeout>[] = [];
  const at = (ms: number, then: () => void) => timers.push(setTimeout(then, ms));
  /** Everything as it ends */
  function finish(panel: Element) {
    const talk = talks.get(panel)!;
    timers.forEach(clearTimeout);
    timers = [];
    part(panel, 'sent').replaceChildren(...talk.sent());
    part(panel, 'restored').replaceChildren(...talk.restored());
    for (const el of panel.querySelectorAll('.soon')) el.classList.remove('soon');
  }

  function play(panel: Element) {
    finish(panel);
    if (calm()) return;
    const talk = talks.get(panel)!;
    const own = part(panel, 'sent');
    const rows = [...part(panel, 'pairs').children];
    const [, told, answer, toldBack, restored] = panel.querySelector('.talk')!.children;
    const maskedNote = part(panel, 'masked-note');
    const restoredNote = part(panel, 'restored-note');
    const come = (el: Element | undefined) => {
      el!.classList.remove('soon');
      el!.animate([{ opacity: 0, transform: 'translateY(12px)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.28, 1)' });
      press(el);
    };
    for (const el of [...rows, told, maskedNote, answer, toldBack, restoredNote, restored]) el!.classList.add('soon');
    own.replaceChildren(...talk.own());
    // The keys come first, then what they do, and then what is said of it
    at(300, () => come(told));
    const start = 900;
    rows.forEach((row, i) =>
      at(start + i * 120, () => {
        const value = (row as HTMLElement).dataset.twin!;
        const from = placeOf(own.querySelector(`[data-twin="${CSS.escape(value)}"]`));
        row.classList.remove('soon');
        flyIn(row.firstElementChild, from, 3);
        pop(row.lastElementChild!);
      }),
    );
    at(start + rows.length * 120 + 80, () => {
      own.replaceChildren(...talk.sent());
      own.querySelectorAll('.tag').forEach(pop);
    });
    at(start + 1000, () => come(maskedNote));
    at(start + 1900, () => come(answer));
    at(start + 3000, () => come(toldBack));
    at(start + 3500, () => come(restoredNote));
    at(start + 4000, () => {
      come(restored);
      restored!.querySelectorAll<HTMLElement>('.value').forEach((el, i) => {
        const row = rows.find((r) => (r as HTMLElement).dataset.twin === el.dataset.twin);
        flyIn(el, placeOf(row?.firstElementChild), -3, i * 120);
      });
    });
  }

  let current = 0;
  function go(to: number) {
    if (to === current) return;
    const side = to > current ? 36 : -36;
    finish(panels[current || 1]!);
    current = to;
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === to));
      tab.tabIndex = i === to ? 0 : -1;
      panels[i]!.hidden = i !== to;
    });
    // The settings and what is said of finding belong to the tool alone
    state.style.visibility = to ? 'hidden' : '';
    if (!calm()) panels[to]!.animate([{ opacity: 0, transform: `translateX(${side}px)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.28, 1)' });
    if (to) play(panels[to]!);
  }
  tabs.forEach((tab, i) => tab.addEventListener('click', () => go(i)));
  list.addEventListener('keydown', (e) => {
    const next = { ArrowLeft: current + tabs.length - 1, ArrowRight: current + 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    go(next % tabs.length);
    tabs[current]!.focus();
  });
  // A narrow screen has no room for the tabs, only for the tool (the same width as in style.css)
  matchMedia('(max-width: 860px)').addEventListener('change', (e) => e.matches && go(0));

  byId('to-tool').addEventListener('click', () => {
    go(0);
    scrollTo({ top: 0 });
  });
}
