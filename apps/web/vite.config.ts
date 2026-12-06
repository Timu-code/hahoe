import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages(/hahoe/) 같은 하위 경로에서도 동작하게 상대 경로로 만든다
  base: './',
  resolve: {
    // transformers.js가 부르는 onnxruntime-web을 WASM 전용 판으로 바꾼다.
    // 이 크기의 모델에는 WebGPU가 필요 없고, 실행 파일이 21.6MB → 11MB(gzip 5.1MB → 2.9MB)로 준다.
    alias: [{ find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/wasm' }],
  },
  build: {
    target: 'es2022',
  },
});
