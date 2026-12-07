// Put the NER model and the onnxruntime-web runtime under apps/web/public/.
// The page then loads these files from its own site and makes no external requests.
//   node scripts/fetch-model.mjs           skip files that are already there and intact
//   node scripts/fetch-model.mjs --force   download again
//   node scripts/fetch-model.mjs --mirror  download again from the mirror only, to check that it still works
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_ID = 'atonlee/koelectra-ko-pii-ner';
const REVISION = '1e75c01e707232401883cf364151bbe2e560c708'; // must match packages/ko/src/model.ts
// Unmodified copy of the files (Apache-2.0) on this repository's releases, used when Hugging Face fails,
// so the build does not depend on one person's model repository staying online.
const MIRROR = { repo: 'Timu-code/hahoe', tag: 'model-koelectra-ko-pii-ner-1e75c01' };
// SHA-256 of each file at REVISION. Downloads and files already on disk are checked against these.
const FILES = {
  'config.json': '65b1c2e17c4eb6d4f5be29e4374784a03c7b886229af948757e55f3b79444a23',
  'tokenizer.json': '9bc85a2412ae3694bffac69cb152a9aafd59fd0357e540a343fa9daa62099c38',
  'tokenizer_config.json': '9cd988573a9588a6085cd353eeefa09b803dba75b03f58d0c1d302aad3078193',
  'onnx/model_quantized.onnx': '9eadc789f994ecc59cecafb9ac159a5e9799b389ef3ced0f7a2c76a9f99103f0',
  'README.md': 'fdf555f378262369d4f6477e3f2f7a07d4b4404bcbbc65e88c73031c92f21597',
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'apps', 'web', 'public');
const mirrorOnly = process.argv.includes('--mirror');
const force = mirrorOnly || process.argv.includes('--force');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function fromHuggingFace(file) {
  return fetch(`https://huggingface.co/${MODEL_ID}/resolve/${REVISION}/${file}`);
}

/** Release files have no folders, so onnx/model_quantized.onnx is stored as model_quantized.onnx. */
async function fromMirror(file) {
  const name = basename(file);
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) return fetch(`https://github.com/${MIRROR.repo}/releases/download/${MIRROR.tag}/${name}`);
  // While the repository is private, its release files can only be downloaded through the API (CI passes a token)
  const headers = { authorization: `Bearer ${token}` };
  const release = await fetch(`https://api.github.com/repos/${MIRROR.repo}/releases/tags/${MIRROR.tag}`, { headers });
  if (!release.ok) return release;
  const asset = (await release.json()).assets.find((a) => a.name === name);
  if (!asset) return new Response(null, { status: 404 });
  return fetch(asset.url, { headers: { ...headers, accept: 'application/octet-stream' } });
}

/** Try each source in turn and keep the first download that matches the checksum. */
async function download(file, hash) {
  const sources = mirrorOnly ? { mirror: fromMirror } : { 'Hugging Face': fromHuggingFace, mirror: fromMirror };
  const errors = [];
  for (const [source, get] of Object.entries(sources)) {
    try {
      const res = await get(file);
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

async function fetchModel() {
  for (const [file, hash] of Object.entries(FILES)) {
    const dest = join(publicDir, 'models', MODEL_ID, file);
    if (!force && (await isIntact(dest, hash))) {
      console.log(`intact      ${file}`);
      continue;
    }
    const { buf, source } = await download(file, hash);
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

await fetchModel();
await copyOrt();
