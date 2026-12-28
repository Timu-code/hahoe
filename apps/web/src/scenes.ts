/** The parts of the page under the tool that answer to the visitor: a name that gets masked, particles, and the jobs */
import { MaskSession, restorations } from '@hahoe/core';
import { LANGUAGE, PAGE } from '@hahoe/texts';
import { PACK } from '@hahoe/ui/language';
import { calm, flyIn, placeOf, pop } from '@hahoe/ui/motion';
import { press } from './places';

const byId = (id: string) => document.getElementById(id)!;

/** Under the question of the visitor somebody writes, and once the answer is there the name in the question is masked */
function maskOpening() {
  const name = byId('flip');
  const reply = byId('reply');
  const mask = () => {
    const width = name.offsetWidth;
    name.className = 'tag';
    // Its brackets are those of the mark
    name.textContent = `${PACK.label('NAME')}1`;
    if (calm()) return;
    // The words around it make room rather than jump
    name.animate([{ width: `${width}px` }, { width: `${name.offsetWidth}px` }], { duration: 350, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
    pop(name);
  };
  if (calm()) return mask();
  reply.classList.add('typing');
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      setTimeout(mask, 900);
      setTimeout(() => reply.classList.remove('typing'), 1900);
    },
    { threshold: 1 },
  );
  seen.observe(name);
}

/**
 * Puts a name back into one answer with the real engine, so the particles are the ones Hahoe writes. In
 * English, which has none, the placeholder is written in several ways and all of them come back.
 */
function setUpParticles() {
  const ANSWER = PAGE.namesAnswer;
  byId('particles-from').append(
    ...ANSWER.split(/(\[[^\]]+\])/).map((text) => (text.startsWith('[') ? Object.assign(document.createElement('span'), { className: 'tag', textContent: text }) : text)),
  );
  const said = byId('particles-to');
  const pick = (name: string) => {
    if (said.dataset.name === name) return;
    const first = said.dataset.name === undefined;
    said.dataset.name = name;
    for (const b of byId('names').children) b.setAttribute('aria-pressed', String(b.textContent === name));
    const session = new MaskSession(PACK);
    session.tagFor(name, 'NAME');
    const before = [...said.querySelectorAll('u')].map((u) => u.textContent);
    said.replaceChildren();
    let pos = 0;
    restorations(ANSWER, session).found.forEach((r, i) => {
      const who = Object.assign(document.createElement('b'), { textContent: r.value });
      said.append(ANSWER.slice(pos, r.start), who);
      if (!first) who.className = 'comes';
      if (LANGUAGE !== 'ko') return void (pos = r.end);
      // The particle, whether it had to change or already fitted
      const fixed = r.text.slice(r.value.length);
      const particle = document.createElement('u');
      particle.textContent = fixed || ANSWER[r.end]!;
      // Once the name has come in, the particle turns if the new name needs another one
      if (before.length && before[i] !== particle.textContent) particle.className = 'turned';
      said.append(particle);
      pos = fixed ? r.end : r.end + 1;
    });
    said.append(ANSWER.slice(pos));
  };
  for (const name of PAGE.names) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.addEventListener('click', () => pick(name));
    byId('names').append(button);
  }
  pick(PAGE.names[0]!);
}

/** One job is open at a time, with its drawing beside the list */
function setUpJobs() {
  const jobs = [...byId('jobs').children];
  const stage = byId('stage');
  const drawings = [...stage.children] as HTMLElement[];
  const beside = stage.parentElement!;
  // On a narrow screen the drawing opens under its job, where it can be seen (the same width as in style.css)
  const narrow = matchMedia('(max-width: 860px)');
  const place = () => (narrow.matches ? jobs.find((job) => job.classList.contains('open'))! : beside).append(stage);
  place();
  narrow.addEventListener('change', place);
  jobs.forEach((job, i) => {
    const button = job.querySelector('button')!;
    button.addEventListener('click', () => {
      const top = button.getBoundingClientRect().top;
      jobs.forEach((other, j) => {
        other.classList.toggle('open', i === j);
        other.querySelector('button')!.setAttribute('aria-expanded', String(i === j));
        drawings[j]!.hidden = true;
      });
      if (narrow.matches) place();
      // Read in between, so the drawing plays again when its job is pressed once more
      void drawings[i]!.offsetWidth;
      drawings[i]!.hidden = false;
      send(drawings[i]!);
      // What closed above it was tall: the pressed one stays under the finger
      scrollBy({ top: button.getBoundingClientRect().top - top, behavior: 'instant' });
    });
  });
}

/** What is found goes over to where it is written next, once the drawing has come up: into the box, or back into the answer */
function send(drawing: HTMLElement) {
  const [from, to] = drawing.dataset.sends?.split(' > ') ?? [];
  if (!to || calm()) return;
  setTimeout(() => {
    const sources = drawing.querySelectorAll(from!);
    drawing.querySelectorAll(to).forEach((el, i) => flyIn(el, placeOf(sources[i]), 3, i * 150));
  }, 1100);
}

/** The tabs of the drawn phone change its screen, as those of the app do. A finger or a mouse plays with them: the drawing is hidden from readers. */
function setUpPhone() {
  const phone = document.querySelector<HTMLElement>('.phone')!;
  const views = phone.querySelectorAll<HTMLElement>('.phone-view');
  const tabs = phone.querySelectorAll('.phone-tabs > span');
  tabs.forEach((tab, i) =>
    tab.addEventListener('click', () => {
      if (tab.classList.contains('on')) return;
      tabs.forEach((other, j) => {
        other.classList.toggle('on', i === j);
        views[j]!.hidden = i !== j;
      });
    }),
  );
}

/** The drawn phone and messenger show the time where the visitor is, written as their browser writes it, like a phone without AM and PM */
function setClocks() {
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const clocks = document.querySelectorAll('.now');
  const tick = () => {
    const now = time.formatToParts().filter((part) => part.type !== 'dayPeriod').map((part) => part.value).join('').trim();
    for (const clock of clocks) clock.textContent = now;
    setTimeout(tick, 60_000 - (Date.now() % 60_000));
  };
  tick();
}

/** Holds what plays by itself until a part of it is on the screen (.waits in style.css) */
function playOnceSeen(scene: Element, part: Element, then = () => {}) {
  if (calm()) return;
  scene.classList.add('waits');
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      scene.classList.remove('waits');
      then();
    },
    // Well inside the window, however low the window is. What lies above the window counts as seen: after
    // a jump past it, the rest of the scene is on the screen before it when coming back up.
    { rootMargin: '99999px 0px -30% 0px' },
  );
  seen.observe(part);
}

/** As long as the brackets stay on a heading (.arrived in style.css) */
const ARRIVED_MS = 1800;

/** A link in the header leads down the page: once there, the heading shows for a moment that this is the place */
function setUpLinks() {
  let stop = () => {};
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.top-links a')) {
    link.addEventListener('click', (e) => {
      // Opened in another tab or window, this page stays where it is
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      stop();
      const heading = document.querySelector(`${link.hash} h2`)!;
      let timer: ReturnType<typeof setTimeout>;
      const arrive = () => {
        clearTimeout(timer);
        removeEventListener('scrollend', arrive);
        heading.classList.add('arrived');
        timer = setTimeout(() => heading.classList.remove('arrived'), ARRIVED_MS);
      };
      stop = () => {
        clearTimeout(timer);
        removeEventListener('scrollend', arrive);
        heading.classList.remove('arrived');
      };
      addEventListener('scrollend', arrive);
      // Already there, or a browser that does not tell
      timer = setTimeout(arrive, 1200);
    });
  }
}

/** The header stays while the page moves under it, and stands out from it then */
function floatHeader() {
  const header = document.querySelector('.top')!;
  const told = () => header.classList.toggle('up', scrollY > 24);
  addEventListener('scroll', told, { passive: true });
  told();
}

/** A row that names keys presses them when the pointer comes to it */
function setUpKeys() {
  for (const row of document.querySelectorAll('.table [role="row"]:has(kbd), .for-windows dl > div')) row.addEventListener('pointerenter', () => press(row));
}

export function setUpScenes() {
  floatHeader();
  setUpLinks();
  setUpKeys();
  maskOpening();
  setUpParticles();
  setUpJobs();
  setUpPhone();
  setClocks();
  playOnceSeen(byId('stage'), byId('stage'), () => send(byId('stage').querySelector<HTMLElement>(':scope > :not([hidden])')!));
  playOnceSeen(document.querySelector('.tally')!, document.querySelector('.meter')!);
}
