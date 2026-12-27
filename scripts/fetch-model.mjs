// Put the models, the onnxruntime-web runtime and the files PDF.js needs under apps/web/public/.
// The page then loads these files from its own site and makes no external requests.
// Their versions are named by hand in the third-party-notices.txt of apps/web/public and apps/extension/src/public.
//   node scripts/fetch-model.mjs           skip files that are already there and intact
//   node scripts/fetch-model.mjs --force   download again
//   node scripts/fetch-model.mjs --mirror  download again from the mirror only, to check that it still works
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Each file with its SHA-256 at `revision`. Downloads and files already on disk are checked against these. */
const MODELS = [
  {
    id: 'Timu-code/hahoe-ko-pii-ner',
    revision: '38ce904d41e0765dd00cb835b0f0bee1cc4322d6', // must match packages/ko/src/model-id.ts
    files: {
      'config.json': '6eb2b024f6144b5df04be1304997765aa8518420998ab1f3151a50f570ba0f91',
      'tokenizer.json': '9bc85a2412ae3694bffac69cb152a9aafd59fd0357e540a343fa9daa62099c38',
      'tokenizer_config.json': '9cd988573a9588a6085cd353eeefa09b803dba75b03f58d0c1d302aad3078193',
      'onnx/model_quantized.onnx': 'b11da0bb903fda5634d8377f97460d15abecf902bea519f99a41b5b0f419eabd',
      'README.md': '47a28c138d32a1a05e6529bf282ab855f4259692149cc1da15c5bad189f12f5c',
    },
  },
  // Read the text in pictures (packages/files/src/ocr-model.ts): one finds the lines, the other reads them.
  // The extension downloads the same files from the demo site and checks them against this list too.
  // When they change, keep the old ones here with their folder: extensions installed before still ask for them.
  ...JSON.parse(readFileSync(new URL('../packages/files/src/ocr-files.json', import.meta.url), 'utf8')).map((m) => ({ ...m, folder: `${m.id}/${m.revision}` })),
];
// Reads English, only in a build that finds it. Installed extensions ask the demo site for it as well, so a newer one comes
// beside it, not in its place. Its folder is named in packages/en/src/model-files.ts.
if (process.env.HAHOE_ENGLISH === '1') {
  const m = JSON.parse(readFileSync(new URL('../packages/en/src/model-files.json', import.meta.url), 'utf8'));
  MODELS.push({ ...m, folder: `${m.id}-${m.revision.slice(0, 7)}` });
}
const REPO = 'Timu-code/hahoe';
/**
 * The release of this repository with an unmodified copy of the files (Apache-2.0), used when Hugging Face fails, so
 * the build does not depend on the model repositories staying online. A new revision needs a new release.
 */
const mirrorOf = ({ id, revision }) => `model-${basename(id)}-${revision.slice(0, 7)}`;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'apps', 'web', 'public');
const mirrorOnly = process.argv.includes('--mirror');
const force = mirrorOnly || process.argv.includes('--force');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function fromHuggingFace(file, { id, revision }) {
  return fetch(`https://huggingface.co/${id}/resolve/${revision}/${file}`);
}

/** Release files have no folders, so onnx/model_quantized.onnx is stored as model_quantized.onnx. */
async function fromMirror(file, model) {
  const name = basename(file);
  const mirror = mirrorOf(model);
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) return fetch(`https://github.com/${REPO}/releases/download/${mirror}/${name}`);
  // With a token (CI passes one), download through the API, which also works for a private repository
  const headers = { authorization: `Bearer ${token}` };
  const release = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${mirror}`, { headers });
  if (!release.ok) return release;
  const asset = (await release.json()).assets.find((a) => a.name === name);
  if (!asset) return new Response(null, { status: 404 });
  return fetch(asset.url, { headers: { ...headers, accept: 'application/octet-stream' } });
}

/** Try each source in turn and keep the first download that matches the checksum. */
async function download(file, hash, model) {
  const sources = { ...(!mirrorOnly && { 'Hugging Face': fromHuggingFace }), mirror: fromMirror };
  const errors = [];
  for (const [source, get] of Object.entries(sources)) {
    try {
      const res = await get(file, model);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (sha256(buf) !== hash) throw new Error('checksum mismatch');
      return { buf, source };
    } catch (e) {
      errors.push(`${source}: ${e.message}`);
    }
  }
  throw new Error(`Could not download ${file} (${errors.join('; ')})`);
}

async function isIntact(path, hash) {
  try {
    return sha256(await readFile(path)) === hash;
  } catch {
    return false;
  }
}

async function fetchModel(model) {
  for (const [file, hash] of Object.entries(model.files)) {
    const dest = join(publicDir, 'models', model.folder ?? model.id, file);
    if (!force && (await isIntact(dest, hash))) {
      console.log(`intact      ${file}`);
      continue;
    }
    const { buf, source } = await download(file, hash, model);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, buf);
    console.log(`downloaded  ${file} (${(buf.length / 1e6).toFixed(1)} MB, ${source})`);
  }
}

// WASM-only build of the onnxruntime-web used by transformers.js (no WebGPU, 14.3 MB / gzip 3.7 MB)
async function copyOrt() {
  const require = createRequire(join(root, 'apps', 'web', 'package.json'));
  // package.json is not in its exports, so find the folder through the entry file (dist/ort.min.js)
  const ortDist = dirname(require.resolve('onnxruntime-web'));
  const destDir = join(publicDir, 'ort');
  await mkdir(destDir, { recursive: true });
  for (const file of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) {
    await copyFile(join(ortDist, file), join(destDir, file));
    console.log(`copied      ort/${file}`);
  }
}

// What PDF.js loads as a file needs it: Korean, Chinese and Japanese character tables, the standard fonts, picture
// decoders, and its worker. The builds for older browsers are used, as the extension runs on Chrome 119.
async function copyPdf() {
  const require = createRequire(join(root, 'packages', 'files', 'package.json'));
  const from = dirname(require.resolve('pdfjs-dist/package.json'));
  const destDir = join(publicDir, 'pdf');
  // Not the engine for scripts inside a PDF, which never run here, nor the decoders for browsers without WASM
  const filter = (path) => !/quickjs|nowasm/i.test(basename(path));
  for (const folder of ['cmaps', 'standard_fonts', 'wasm']) await cp(join(from, folder), join(destDir, folder), { recursive: true, filter });
  await copyFile(join(from, 'legacy', 'build', 'pdf.worker.min.mjs'), join(destDir, 'pdf.worker.mjs'));
  console.log('copied      pdf/');
}

for (const model of MODELS) await fetchModel(model);
await copyOrt();
await copyPdf();
