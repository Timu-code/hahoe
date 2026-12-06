import { defineConfig, type Plugin } from 'vite';

/**
 * 배포본에만 CSP를 건다. 모든 파일(페이지, 탐지 모델, WASM)을 같은 사이트에서 받으므로
 * connect-src 'self'로 외부 요청을 막을 수 있다. 개발 서버는 HMR 때문에 건너뛴다.
 * GitHub Pages는 응답 헤더를 바꿀 수 없어 <meta>로 넣는다.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'hahoe-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

export default defineConfig({
  // GitHub Pages(/hahoe/) 같은 하위 경로에서도 동작하게 상대 경로로 만든다
  base: './',
  plugins: [csp()],
  resolve: {
    // transformers.js가 부르는 onnxruntime-web을 WASM 전용 판으로 바꾼다.
    // 이 크기의 모델에는 WebGPU가 필요 없고, 실행 파일이 21.6MB → 11MB(gzip 5.1MB → 2.9MB)로 준다.
    alias: [{ find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/wasm' }],
  },
  build: {
    target: 'es2022',
    // transformers.js 조각(약 540KB)은 페이지가 뜬 뒤에 따로 받으므로 경고 기준을 올린다
    chunkSizeWarningLimit: 600,
  },
});
