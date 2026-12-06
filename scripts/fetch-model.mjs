// Put the NER model and the onnxruntime-web runtime under apps/web/public/.
// The page then loads these files from its own site and makes no external requests.
//   node scripts/fetch-model.mjs          skip files that already exist
//   node scripts/fetch-model.mjs --force  download again
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_ID = 'atonlee/koelectra-ko-pii-ner';
const REVISION = '1e75c01e707232401883cf364151bbe2e560c708'; // must match packages/ko/src/model.ts
const FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx', 'README.md'];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'apps', 'web', 'public');
const force = process.argv.includes('--force');

async function exists(path) {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
}

async function fetchModel() {
  for (const file of FILES) {
    const dest = join(publicDir, 'models', MODEL_ID, file);
    if (!force && (await exists(dest))) {
      console.log(`exists      ${file}`);
      continue;
    }
    const url = `https://huggingface.co/${MODEL_ID}/resolve/${REVISION}/${file}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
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
