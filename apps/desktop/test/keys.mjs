/**
 * Masks and restores with the real shortcuts, in a window of another program:
 * `node apps/desktop/test/keys.mjs <the built program> <folder for pictures>`.
 * It takes over the keyboard and the clipboard, so it only runs on GitHub's machines: macOS, and Linux on Xvfb.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

if (!process.env.GITHUB_ACTIONS) throw new Error('This takes over the keyboard and the clipboard: it only runs on GitHub');
const [program, pictures] = process.argv.slice(2);
const beside = (file) => fileURLToPath(new URL(file, import.meta.url));
const run = (command, args, input) =>
  execFileSync(command, args, { input, encoding: 'utf8', timeout: 30_000, stdio: ['pipe', input === undefined ? 'pipe' : 'ignore', 'inherit'], env: { ...process.env, LC_ALL: 'en_US.UTF-8' } });

const systems = {
  darwin: {
    target: ['swift', beside('target.swift')],
    press: (letter) => run('osascript', ['-e', `tell application "System Events" to key code ${{ v: 9, c: 8 }[letter]} using {control down, option down}`]),
    copy: (text) => run('pbcopy', [], text),
    clipboard: () => run('pbpaste', []),
    picture: (file) => run('screencapture', ['-x', file]),
  },
  linux: {
    target: ['/usr/bin/python3', beside('target.py')],
    press: (letter) => run('xdotool', ['key', `ctrl+alt+${letter}`]),
    copy: (text) => run('xclip', ['-selection', 'clipboard'], text),
    clipboard: () => run('xclip', ['-selection', 'clipboard', '-out']),
    picture: (file) => run('scrot', ['--overwrite', file]),
  },
};
const system = systems[process.platform];

mkdirSync(pictures, { recursive: true });
let step = 0;
const picture = (name) => system.picture(join(pictures, `${++step}-${name}.png`));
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
      throw new Error(`${what}: not within ${seconds} s. There was ${JSON.stringify(now)}`);
    }
    await sleep(250);
  }
}

const NAME = '김하늘';
const ORIGINAL = `${NAME} 고객님 연락처는 010-1234-5678, 메일은 haneul.kim@example.com입니다.`;
const written = join(mkdtempSync(join(tmpdir(), 'hahoe-')), 'target.txt');
const typed = () => (existsSync(written) ? readFileSync(written, 'utf8') : '');

assert.equal(execFileSync(program, ['--check'], { encoding: 'utf8' }), '');
// As it starts when the user signs in: only the tray, no window
const hahoe = spawn(program, ['--hidden'], { stdio: 'inherit' });
let ended;
hahoe.on('exit', (code, signal) => (ended = code ?? signal));
const target = spawn(system.target[0], [...system.target.slice(1), written], { stdio: 'inherit' });
try {
  await until('The window of the other program opens', 60, typed, (text) => text === 'ready');
  // The page loads and turns the shortcuts on. Nothing outside tells when.
  await sleep(20_000);
  assert.equal(ended, undefined, `The program ended by itself: ${ended}`);
  picture('before');

  system.copy(ORIGINAL);
  system.press('v');
  const masked = await until('The masked text is pasted', 90, typed, (text) => text !== 'ready' && text !== '');
  picture('masked');
  console.log('pasted:', masked);
  for (const value of [NAME, '010-1234-5678', 'haneul.kim@example.com']) assert(!masked.includes(value), `${value} went out`);
  const name = /\[이름\d+\]/.exec(masked)?.[0];
  assert(name, 'The name has a placeholder');
  await until('The clipboard is given back', 15, system.clipboard, (text) => text === ORIGINAL);

  system.copy(`${name}님께 안내를 보냈습니다.`);
  system.press('c');
  await until('The answer is restored', 30, system.clipboard, (text) => text === `${NAME}님께 안내를 보냈습니다.`);
  picture('restored');

  // Started again it shows the window of the one that runs, and ends itself
  execFileSync(program, [], { timeout: 30_000 });
  await sleep(3_000);
  picture('window');
  execFileSync(program, ['--quit'], { timeout: 30_000 });
  await until('The program ends', 15, () => ended, (code) => code === 0);
  console.log('Masked, given back, restored and ended.');
} finally {
  target.kill();
  hahoe.kill();
}
