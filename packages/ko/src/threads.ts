/**
 * Threads for ONNX Runtime's WASM backend in this context: half the logical cores, at most 4 (also
 * ONNX Runtime's own default), when the context is cross-origin isolated. Without isolation there is
 * no SharedArrayBuffer, so only 1.
 */
export function wasmThreads(): number {
  if (!globalThis.crossOriginIsolated) return 1;
  return Math.min(4, Math.max(1, Math.floor((globalThis.navigator?.hardwareConcurrency ?? 2) / 2)));
}
