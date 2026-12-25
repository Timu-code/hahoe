/**
 * Masks and restores with the real shortcuts, in a window of another program:
 * `node apps/desktop/test/keys.mjs <the built program> <folder for pictures> [Hahoe.app]`.
 * It takes over the keyboard and the clipboard, so it only runs on GitHub's machines: macOS, and Linux on Xvfb.
 * Hahoe.app is then opened as a user opens it, who has not let it press keys yet.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

if (!process.env.GITHUB_ACTIONS) throw new Error('This takes over the keyboard and the clipboard: it only runs on GitHub');
const [program, pictures, bundle] = process.argv.slice(2);
const beside = (file) => fileURLToPath(new URL(file, import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'hahoe-'));
const run = (command, args, input) =>
  execFileSync(command, args, { input, encoding: 'utf8', timeout: 120_000, stdio: ['pipe', input === undefined ? 'pipe' : 'ignore', 'inherit'], env: { ...process.env, LC_ALL: 'en_US.UTF-8' } });
const ask = (question) => run('osascript', ['-e', `tell application "System Events" to ${question}`]).trim();

const systems = {
  darwin: {
    target: () => {
      run('swiftc', ['-o', join(folder, 'target'), beside('target.swift')]);
      return [join(folder, 'target')];
    },
    // A program that is started from another one does not always come to the front by itself
    bringToFront: (pid) => ask(`set frontmost of (first process whose unix id is ${pid}) to true`),
    isInFront: (pid) => ask('get unix id of first process whose frontmost is true') === String(pid),
    press: (letter) => ask(`key code ${{ v: 9, c: 8 }[letter]} using {control down, option down}`),
    copy: (text) => run('pbcopy', [], text),
    clipboard: () => run('pbpaste', []),
    picture: (file) => run('screencapture', ['-x', file]),
  },
  linux: {
    target: () => ['/usr/bin/python3', beside('target.py')],
    bringToFront: () => run('xdotool', ['search', '--sync', '--name', '^Target$', 'windowactivate']),
    isInFront: () => run('xdotool', ['getactivewindow', 'getwindowname']).trim() === 'Target',
    press: (letter) => run('xdotool', ['key', `ctrl+alt+${letter}`]),
    copy: (text) => run('xclip', ['-selection', 'clipboard'], text),
    clipboard: () => run('xclip', ['-selection', 'clipboard', '-out']),
    picture: (file) => run('scrot', ['--overwrite', file]),
  },
};
const system = systems[process.platform];

mkdirSync(pictures, { recursive: true });
let step = 0;
/** Only to look at afterwards: the check goes on without it */
const picture = (name) => {
  try {
    system.picture(join(pictures, `${++step}-${name}.png`));
  } catch (error) {
    console.log(`No picture of ${name}: ${error}`);
  }
};
/** Started again, it shows the window of the one that runs, and ends itself */
const showWindow = async (name) => {
  execFileSync(program, [], { timeout: 30_000 });
  await sleep(3_000);
  picture(name);
};
/** Waits for something to be so, and tells what there was instead */
async function until(what, seconds, look, right) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    let now;
    try {
      now = look();
    } catch (error) {
      now = String(error);
    }
    if (right(now)) return now;
    if (Date.now() > end) {
      picture('failed');
      // Its window tells more
      if (ended === undefined) await showWindow('failed-window');
      throw new Error(`${what}: not within ${seconds} s. There was ${JSON.stringify(now)}`);
    }
    await sleep(250);
  }
}

const NAME = '김하늘';
const ORIGINAL = `${NAME} 고객님 연락처는 010-1234-5678, 메일은 haneul.kim@example.com입니다.`;
const written = join(folder, 'target.txt');
const typed = () => (existsSync(written) ? readFileSync(written, 'utf8') : '');

assert.equal(execFileSync(program, ['--check'], { encoding: 'utf8' }), '');
const [opens, ...file] = system.target();
// As it starts when the user signs in: only the tray, no window
const hahoe = spawn(program, ['--hidden'], { stdio: 'inherit' });
let ended;
hahoe.on('exit', (code, signal) => (ended = code ?? signal));
const target = spawn(opens, [...file, written], { stdio: 'inherit' });
try {
  await until('The window of the other program opens', 60, typed, (text) => text === 'ready');
  // The page loads and turns the shortcuts on. Nothing outside tells when.
  await sleep(20_000);
  assert.equal(ended, undefined, `The program ended by itself: ${ended}`);
  system.bringToFront(target.pid);
  await until('The other program is in front', 15, () => system.isInFront(target.pid), (is) => is === true);
  picture('before');

  system.copy(ORIGINAL);
  const pressed = Date.now();
  system.press('v');
  await until('The masked text is pasted', 90, typed, (text) => text !== 'ready' && text !== '');
  console.log(`after ${Date.now() - pressed} ms, with the start of the model if it was not ready`);
  // Until it is written to the end, and the notice, which comes later the first time, stands still
  await sleep(2_500);
  const masked = typed();
  picture('masked');
  console.log('pasted:', masked);
  for (const value of [NAME, '010-1234-5678', 'haneul.kim@example.com']) assert(!masked.includes(value), `${value} went out`);
  const name = /\[이름\d+\]/.exec(masked)?.[0];
  assert(name, 'The name has a placeholder');
  await until('The clipboard is given back', 15, system.clipboard, (text) => text === ORIGINAL);

  system.copy(`${name}님께 안내를 보냈습니다.`);
  system.press('c');
  await until('The answer is restored', 30, system.clipboard, (text) => text === `${NAME}님께 안내를 보냈습니다.`);
  await sleep(1_000);
  picture('restored');

  // Another program, such as a clipboard manager, reads the text while the one in front stands still: what was copied
  // is not given back before that one has pasted
  const before = typed();
  system.copy(ORIGINAL);
  target.kill('SIGSTOP');
  system.press('v');
  await until('The masked text is lent', 30, system.clipboard, (text) => text.includes('[이름'));
  await sleep(7_000);
  assert(!system.clipboard().includes(NAME), 'The original came back before the paste');
  target.kill('SIGCONT');
  await until('It is pasted after all', 15, typed, (text) => text.length > before.length);
  assert(!typed().includes(NAME), 'The original was pasted');
  await until('The clipboard is given back', 15, system.clipboard, (text) => text === ORIGINAL);

  await showWindow('window');
  // The name for StartupWMClass in the entry that install.sh writes
  if (process.platform === 'linux') console.log(run('xprop', ['-name', 'Hahoe', 'WM_CLASS']).trim());
  execFileSync(program, ['--quit'], { timeout: 30_000 });
  await until('The program ends', 15, () => ended, (code) => code === 0);
  console.log('Masked, given back, restored and ended.');

  if (process.platform === 'linux') {
    // Where the shortcuts do not work it says so, and ends
    const refuses = spawn(program, [], { stdio: 'inherit', env: { ...process.env, WAYLAND_DISPLAY: 'nowhere', XDG_CURRENT_DESKTOP: 'unsupported' } });
    let code;
    refuses.on('exit', (now) => (code = now));
    await sleep(6_000);
    picture('wayland');
    run('xdotool', ['key', 'Escape']);
    await until('It ends on an unsupported Wayland desktop', 15, () => code, (now) => now === 1);
  }

  if (bundle) {
    const pid = () => run('pgrep', ['-f', `${bundle}/Contents/MacOS/`]).trim();
    const windows = () => Number(ask(`count windows of (first process whose unix id is ${pid()})`));
    const front = async () => {
      system.bringToFront(target.pid);
      await until('The other program is in front', 15, () => system.isInFront(target.pid), (is) => is === true);
    };
    run('open', [bundle, '--args', '--hidden']);
    await sleep(20_000);
    assert.equal(windows(), 0, 'It waits in the menu bar');

    // Not allowed to press keys: the masked text waits on the clipboard, and the notice says what to do
    await front();
    const before = typed();
    system.copy(ORIGINAL);
    system.press('v');
    await until('The masked text is on the clipboard', 60, system.clipboard, (text) => text.includes('[이름'));
    await sleep(1_500);
    picture('not-allowed');
    assert(!system.clipboard().includes(NAME));
    assert.equal(typed(), before, 'Nothing is pasted');

    // Opened again, as from Spotlight, it shows its window
    run('open', [bundle]);
    await until('The window opens', 15, windows, (count) => count === 1);
    await sleep(1_500);
    picture('opened-again');
    // Command+Q asks first while the mapping holds values
    ask('key code 12 using command down');
    await sleep(1_500);
    picture('asks-to-quit');
    assert(pid(), 'It still runs');
    execFileSync(`${bundle}/Contents/MacOS/hahoe-desktop`, ['--quit'], { timeout: 30_000 });
    console.log('Opened as a user opens it: nothing pasted without leave, shown again, and asks before it ends.');
  }
} finally {
  // It may stand still
  target.kill('SIGKILL');
  hahoe.kill();
}
