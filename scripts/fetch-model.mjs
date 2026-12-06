// 탐지 모델과 onnxruntime-web 실행 파일을 apps/web/public/ 아래에 놓는다.
// 페이지가 이 파일들을 같은 사이트에서 받게 해서, 외부로 나가는 요청이 없게 한다.
//   node scripts/fetch-model.mjs          이미 있으면 건너뜀
//   node scripts/fetch-model.mjs --force  다시 받음
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_ID = 'atonlee/koelectra-ko-pii-ner';
const REVISION = '1e75c01e707232401883cf364151bbe2e560c708'; // packages/ko/src/model.ts와 같아야 한다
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
      console.log(`있음  ${file}`);
      continue;
    }
    const url = `https://huggingface.co/${MODEL_ID}/resolve/${REVISION}/${file}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} → ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, buf);
    console.log(`받음  ${file} (${(buf.length / 1e6).toFixed(1)} MB)`);
  }
}

// transformers.js가 쓰는 onnxruntime-web의 WASM 전용 판(WebGPU 없는 판, 11MB / gzip 2.9MB)
async function copyOrt() {
  const require = createRequire(join(root, 'apps', 'web', 'package.json'));
  // package.json은 exports에 없어서 진입 파일(dist/ort.min.js)로 위치를 찾는다
  const ortDist = dirname(require.resolve('onnxruntime-web'));
  const destDir = join(publicDir, 'ort');
  await mkdir(destDir, { recursive: true });
  for (const file of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) {
    await copyFile(join(ortDist, file), join(destDir, file));
    console.log(`복사  ort/${file}`);
  }
}

await fetchModel();
await copyOrt();
