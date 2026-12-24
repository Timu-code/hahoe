/**
 * Writes the notices of the Rust libraries compiled into the desktop program, on any of its systems, from the
 * license files that came with their sources: `node scripts/rust-notices.mjs`, after Cargo.lock changes. With
 * --check it only says whether the file is up to date. Needs cargo, which downloads what the other systems use.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const crate = join(root, 'apps/desktop/src-tauri');
const out = join(root, 'apps/web/public/program-third-party-notices.txt');
const TARGETS = {
  Windows: ['x86_64-pc-windows-msvc'],
  macOS: ['aarch64-apple-darwin', 'x86_64-apple-darwin'],
  Linux: ['x86_64-unknown-linux-gnu', 'aarch64-unknown-linux-gnu'],
};

const cargo = (...args) => execFileSync('cargo', args, { cwd: crate, encoding: 'utf8', maxBuffer: 1 << 28 });
cargo('fetch', '--locked');

/** What ends up in the program, and on which systems: not the build tools, and not the macros that only run while it is compiled */
const built = new Map();
for (const [system, targets] of Object.entries(TARGETS)) {
  for (const target of targets) {
    for (const line of cargo('tree', '--locked', '--target', target, '-e', 'normal,no-proc-macro', '--prefix', 'none', '-f', '{p}').split('\n')) {
      const library = line.split(' ').slice(0, 2).join(' ').trim();
      if (library) built.set(library, new Set([...(built.get(library) ?? []), system]));
    }
  }
}
const systemsOf = (p) => [...(built.get(`${p.name} v${p.version}`) ?? [])];
const libraries = JSON.parse(cargo('metadata', '--locked', '--format-version', '1'))
  .packages.filter((p) => p.source && systemsOf(p).length)
  .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1));
const only = (p) => (systemsOf(p).length < Object.keys(TARGETS).length ? ` (${systemsOf(p).join(', ')})` : '');

const folderOf = (library) => dirname(library.manifest_path);
const isLicense = (f) => /^(licen[cs]e|copying|unlicense|notice|copyright)/i.test(f) && !/\.(rs|json|spdx)$/i.test(f);

/** The license files of a library, or else those of another one from the same repository. Where it leaves the choice, the one taken is MIT. */
function licenseFiles(library) {
  const has = (l) => readdirSync(folderOf(l)).some(isLicense);
  const from = [library, ...libraries.filter((l) => l.repository && l.repository === library.repository)].find(has);
  if (!from) return [];
  const folder = folderOf(from);
  const all = readdirSync(folder).filter(isLicense);
  const mit = all.filter((f) => /mit/i.test(f));
  const either = /\bMIT\b/.test(library.license ?? '') && !/\bAND\b/.test(library.license);
  const taken = either && mit.length ? [...mit, ...all.filter((f) => /^(notice|copyright)/i.test(f))] : all;
  return taken.sort().map((f) => readFileSync(join(folder, f), 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').trim());
}

/** Text of a license -> the libraries that come with it */
const texts = new Map();
const without = [];
for (const library of libraries) {
  const files = licenseFiles(library);
  if (!files.length) without.push(library);
  for (const text of files) texts.set(text, [...(texts.get(text) ?? []), `${library.name} ${library.version}`]);
}

// Its library links Microsoft's loader into the program, whose license only comes with the WebView2 package on NuGet
const LOADER = { from: 'webview2-com-sys 0.39.1', name: 'Microsoft.Web.WebView2 1.0.3800.47' };
if (!libraries.some((l) => `${l.name} ${l.version}` === LOADER.from)) {
  throw new Error(`${LOADER.from} is gone: put the license of the WebView2 loader now in use in apps/desktop/licenses, and its version here`);
}
const loader = readFileSync(join(root, 'apps/desktop/licenses/webview2-loader.txt'), 'utf8').replaceAll('\r\n', '\n').trim();
texts.set(loader, [...(texts.get(loader) ?? []), `${LOADER.name} (WebView2 loader)`]);

const line = '-'.repeat(80);
const notices = `Hahoe 데스크톱 프로그램에 함께 컴파일된 Rust 라이브러리와 라이선스
Rust libraries compiled into the Hahoe desktop program

Written by scripts/rust-notices.mjs. What the program shares with the demo page is in third-party-notices.txt.
A library that can be used under one of several licenses, MIT among them, is used under MIT.
The source code of every library is at its address below, and at https://crates.io.
A library that is not in the program on every system has the ones it is on in brackets.
The Rust standard library is compiled in too: MIT OR Apache-2.0, https://github.com/rust-lang/rust
On Windows so is Microsoft's WebView2 loader: BSD-3-Clause, https://www.nuget.org/packages/Microsoft.Web.WebView2

${libraries.map((l) => `${l.name} ${l.version}: ${l.license ?? 'see below'}${only(l)}\n  ${l.repository ?? `https://crates.io/crates/${l.name}`}`).join('\n')}
${without.length ? `\nThese come without a license file of their own, and are under the license named above:\n${without.map((l) => `${l.name} ${l.version}${l.authors.length ? ` (${l.authors.map((a) => a.split('<')[0].trim()).join(', ')})` : ''}`).join('\n')}\n` : ''}
${[...texts].map(([text, names]) => `${line}\n${names.join(', ')}\n${line}\n\n${text}\n`).join('\n')}`;

if (process.argv.includes('--check')) {
  const same = existsSync(out) && readFileSync(out, 'utf8').replaceAll('\r\n', '\n') === notices;
  console.log(same ? 'The notices are up to date.' : 'The notices are out of date. Run `node scripts/rust-notices.mjs`.');
  process.exitCode = same ? 0 : 1;
} else {
  writeFileSync(out, notices);
  console.log(`${libraries.length} libraries, ${texts.size} license texts, ${without.length} without a file`);
}
