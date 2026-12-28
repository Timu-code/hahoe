/**
 * Runs the model in the WASM build of ONNX Runtime, with the very file that the page, the extension and
 * the program ship. In Node, transformers.js would take the native build. That one rounds differently,
 * so the scores were those of a runtime nobody uses, off by a few borderline places.
 *
 * transformers.js looks for a runtime under this name while it loads: import this file before it, and
 * give the detector `device: 'auto'`.
 */
import * as ort from 'onnxruntime-web';

// Without a path, transformers.js downloads the file from a CDN
ort.env.wasm.wasmPaths = new URL('../apps/web/public/ort/', import.meta.url).href;
ort.env.wasm.numThreads = 4;
Object.assign(globalThis, { [Symbol.for('onnxruntime')]: ort });
