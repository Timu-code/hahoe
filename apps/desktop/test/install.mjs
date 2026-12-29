// Tests the installer (install.ps1) on Windows, in folders and registry keys of its own:
//   node apps/desktop/test/install.mjs [program.exe]
// A small server stands in for GitHub. The program is a real build, since the installer starts it to see that it runs.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const file = (path) => fileURLToPath(new URL(path, import.meta.url));
const program = readFileSync(process.argv[2] ?? file('../src-tauri/target/release/hahoe-desktop.exe'));
const menu = file('../../../install.ps1');
// As the name of a user may be: with letters that the code page of a Korean Windows lacks, or that of an English one
const root = mkdtempSync(join(tmpdir(), 'hahoe 설치’s é시험-'));
const key = `HKCU:\\Software\\HahoeTest-${process.pid}`;
const [dir, data, start] = ['Programs\\Hahoe', 'io.github.timu-code.hahoe', 'Menu'].map((name) => join(root, name));
mkdirSync(start);

let release = { version: '0.7.0', digest: undefined };
let served = program;
const digest = () => `sha256:${createHash('sha256').update(served).digest('hex')}`;
const server = createServer((request, answer) => {
  if (request.url === '/program') return answer.end(served);
  const asset = { name: 'Hahoe-windows-x64.exe', size: served.length, digest: release.digest ?? digest(), browser_download_url: `http://127.0.0.1:${server.address().port}/program` };
  answer.setHeader('Content-Type', 'application/json; charset=utf-8');
  // The newest release is one of the extension alone, and a draft is never offered
  answer.end(JSON.stringify([{ tag_name: 'v9.0.0', draft: true, assets: [asset] }, { tag_name: 'v0.8.0', assets: [] }, { tag_name: `v${release.version}`, html_url: 'https://example.com', assets: [asset] }]));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

// The program answers --quit for whichever Hahoe runs, so one the user has open must not be in the way
const running = () => /hahoe/i.test(spawnSync('tasklist', ['/NH']).stdout.toString());
assert.ok(!running(), 'close Hahoe first');

const quote = (s) => `'${s.replace(/['’]/g, '$&$&')}'`;
/** Runs a command in the PowerShell given by SHELL_UNDER_TEST, or in the one Windows has */
const run = (command) =>
  new Promise((done) => {
    const shell = spawn(process.env.SHELL_UNDER_TEST ?? 'powershell.exe', ['-NoProfile', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${command}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    for (const pipe of [shell.stdout, shell.stderr]) pipe.setEncoding('utf8').on('data', (text) => (said += text));
    shell.on('close', () => done(said));
  });
const places = `-From http://127.0.0.1:${server.address().port}/releases -Dir ${quote(dir)} -Data ${quote(data)} -Menu ${quote(start)} -Keys ${quote(key)}`;
/** As irm | iex runs it: from its text, inside the session of the user, which goes on after it */
const setup = async (job, more = '-Language ko') => {
  const said = await run(`Set-StrictMode -Version Latest; & ([scriptblock]::Create([IO.File]::ReadAllText(${quote(menu)}))) -Do ${job} -Yes ${places} ${more}; 'the session goes on'; "left behind: $(Get-Command Uninstall -CommandType Function -ErrorAction SilentlyContinue)|$ErrorActionPreference"`);
  assert.match(said, /the session goes on\s+left behind: \|Continue/, said);
  return said;
};
const value = async (path, name) => (await run(`(Get-ItemProperty -LiteralPath ${quote(`${key}\\${path}`)} -ErrorAction SilentlyContinue).${name}`)).trim();
/** Where the link in the Start menu leads, by its full name: the folder for temporary files may be given by a short one */
const leadsTo = async () => realpathSync.native((await run(`(New-Object -ComObject Shell.Application).NameSpace(${quote(start)}).ParseName('Hahoe.lnk').GetLink.Path`)).trim());
/** Leaves no Korean in what the menu said in English, but for the name and the folder of this test */
const inEnglish = (said) => {
  const [text, folder] = [said, root].map((s) => s.replace(/\s/g, ''));
  assert.doesNotMatch(text.replaceAll(folder, '').replaceAll('하회', ''), /\p{Script=Hangul}/u, said);
  return said;
};
const files = () => (existsSync(dir) ? readdirSync(dir, { recursive: true }).sort() : []);
const installed = ['Hahoe.exe', 'setup', 'setup\\menu.ps1'];

try {
  // iex would take a byte order mark for part of the first command
  assert.equal(readFileSync(menu)[0], '#'.charCodeAt(0));
  // A comment aside, nothing in the menu may end the session of the user
  assert.doesNotMatch(readFileSync(menu, 'utf8').replace(/#.*$/gm, ''), /\bexit\b/i);

  release.digest = `sha256:${'0'.repeat(64)}`;
  assert.match(await setup('install'), /다릅니다/);
  assert.deepEqual([files(), readdirSync(start)], [[], []], 'a file that is not the one on GitHub leaves nothing behind');

  release.digest = undefined;
  // Something else stands where the link goes: a first installation that fails halfway is not taken for one later on
  mkdirSync(join(start, 'Hahoe.lnk'));
  assert.doesNotMatch(await setup('install'), /설치를 마쳤습니다/);
  assert.deepEqual([files(), readdirSync(start), await value('Uninstall\\Hahoe', 'DisplayName')], [[], ['Hahoe.lnk'], '']);
  rmdirSync(join(start, 'Hahoe.lnk'));

  assert.match(await setup('install'), /Hahoe 0\.7\.0\s+설치를 마쳤습니다/);
  assert.deepEqual([files(), readdirSync(start)], [installed, ['Hahoe.lnk']]);
  assert.equal(await leadsTo(), realpathSync.native(join(dir, 'Hahoe.exe')));
  assert.ok(readFileSync(join(dir, 'Hahoe.exe')).equals(program));
  assert.equal(await value('Uninstall\\Hahoe', 'DisplayVersion'), '0.7.0');
  assert.match(await value('Uninstall\\Hahoe', 'UninstallString'), /^powershell\.exe -NoProfile -Command "& \(.+\) -Do remove -Language ko"$/);
  assert.equal(await value('Run', 'Hahoe'), '', 'it never starts with Windows unasked');

  // Newer than the program itself, whose own version counts: an older one is never put in its place
  release = { version: '8.0.0', digest: `sha256:${'0'.repeat(64)}` };
  await setup('install');
  assert.ok(readFileSync(join(dir, 'Hahoe.exe')).equals(program), 'an update that fails leaves the program as it was');
  assert.equal(await value('Uninstall\\Hahoe', 'DisplayVersion'), '0.7.0');
  release.digest = undefined;
  // Windows does not start it, as when a rule of the PC refuses it: said so, and nothing changes
  served = Buffer.from('not a program');
  assert.match(await setup('install'), /실행을\s+막았습니다/);
  assert.ok(readFileSync(join(dir, 'Hahoe.exe')).equals(program));
  assert.deepEqual(files(), installed);
  served = program;
  // A program that runs is ended first, as its own menu would. In English, as the program asks for it when its screens are.
  const open = spawn(join(dir, 'Hahoe.exe'), ['--hidden'], { env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: join(root, 'webview') } });
  const ended = new Promise((done) => open.on('exit', done));
  await new Promise((done) => setTimeout(done, 4000));
  assert.ok(running());
  assert.match(inEnglish(await setup('install', '-Language en')), /Updated\s+Hahoe\s+\d+\.\d+\.\d+\s+to\s+8\.0\.0/);
  assert.equal(await ended, 0, 'it ends by itself, not by force');
  assert.equal(await value('Uninstall\\Hahoe', 'DisplayVersion'), '8.0.0');
  assert.deepEqual(files(), installed);

  // The PC went off between the two moves of an update: the old program is back at the next start, whatever comes of it
  renameSync(join(dir, 'Hahoe.exe'), join(dir, 'setup', 'old.exe'));
  release.digest = `sha256:${'0'.repeat(64)}`;
  await setup('install');
  assert.deepEqual(files(), installed);

  // Removed from the list of apps in Windows: the copy beside the program, without a connection, in the language it was
  // installed in
  server.close();
  mkdirSync(data);
  writeFileSync(join(data, 'settings'), '');
  mkdirSync(join(dir, 'Hahoe.exe.old'));
  writeFileSync(join(dir, 'Hahoe.exe.old', 'mine.txt'), '');
  await run(`New-Item ${quote(`${key}\\Run`)} -Force | Out-Null; Set-ItemProperty -LiteralPath ${quote(`${key}\\Run`)} -Name Hahoe -Value x`);
  const uninstall = await value('Uninstall\\Hahoe', 'UninstallString');
  assert.match(uninstall, / -Do remove -Language en"$/);
  const inner = /-Command "(.+)"$/.exec(uninstall)[1];
  assert.match(inEnglish(await run(`${inner} -Yes ${places}`)), /Hahoe was removed/);
  assert.deepEqual([files(), readdirSync(start), existsSync(data)], [['Hahoe.exe.old', 'Hahoe.exe.old\\mine.txt'], [], false], 'what the user put beside it stays');
  assert.equal((await value('Uninstall\\Hahoe', 'DisplayVersion')) + (await value('Run', 'Hahoe')), '');
  console.log('The installer works.');
} finally {
  server.close();
  spawnSync('powershell.exe', ['-NoProfile', '-Command', `Remove-Item -LiteralPath ${quote(key)} -Recurse -Force -ErrorAction SilentlyContinue`]);
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
