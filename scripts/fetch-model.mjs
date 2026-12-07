// Put the NER model and the onnxruntime-web runtime under apps/web/public/.
// The page then loads these files from its own site and makes no external requests.
//   node scripts/fetch-model.mjs          skip files that are already there and intact
//   node scripts/fetch-model.mjs --force  download again
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_ID = 'atonlee/koelectra-ko-pii-ner';
const REVISION = '1e75c01e707232401883cf364151bbe2e560c708'; // must match packages/ko/src/model.ts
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
const force = process.argv.includes('--force');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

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
    const url = `https://huggingface.co/${MODEL_ID}/resolve/${REVISION}/${file}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (sha256(buf) !== hash) throw new Error(`${url} → checksum mismatch`);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, buf);
    console.log(`downloaded  ${file} (${(buf.length / 1e6).toFixed(1)} MB)`);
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
