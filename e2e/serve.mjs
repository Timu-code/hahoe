// Static server for apps/web/dist (or the folder next to it that E2E_DIST names) used by the end-to-end tests.
// Besides serving files it counts requests per path and can pretend to be offline, through test-only routes:
//   GET  /__e2e/hits    request counts since the last reset, as JSON
//   POST /__e2e/reset   clear the counts
//   POST /__e2e/down    drop every other request, as if the site were unreachable
//   POST /__e2e/up      serve again, model files included
//   POST /__e2e/hide-model  answer 404 for the model files, as if they could not be loaded
//   POST /__e2e/hold/ko  answer for the weights of this language only after /__e2e/let/ko (or /__e2e/up). A route of
//                        Playwright does not hold them everywhere: the service worker or a worker asks for them.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL(`../apps/web/${process.env.E2E_DIST ?? 'dist'}/`, import.meta.url));
const port = Number(process.env.E2E_PORT ?? 4180);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

let hits = {};
let down = false;
let hideModel = false;
/** Languages whose weights are held, with what lets them go */
const held = new Map();
const letGo = (language) => {
  held.get(language)?.go();
  held.delete(language);
};

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  if (path.startsWith('/__e2e/')) {
    if (path === '/__e2e/hits') res.end(JSON.stringify(hits));
    else {
      if (path === '/__e2e/reset') hits = {};
      if (path === '/__e2e/down') down = true;
      if (path === '/__e2e/up') {
        down = hideModel = false;
        for (const language of held.keys()) letGo(language);
      }
      const [, what, language] = /^\/__e2e\/(hold|let)\/(\w+)$/.exec(path) ?? [];
      if (what === 'hold') {
        let go;
        held.set(language, { wait: new Promise((done) => (go = done)), go });
      }
      if (what === 'let') letGo(language);
      if (path === '/__e2e/hide-model') hideModel = true;
      res.end('ok');
    }
    return;
  }
  if (down) {
    req.socket.destroy();
    return;
  }
  if (hideModel && path.startsWith('/models/')) {
    res.writeHead(404);
    res.end();
    return;
  }
  await held.get(/hahoe-(\w+)-pii-ner.*\.onnx$/.exec(path)?.[1])?.wait;
  const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
  hits[path] = (hits[path] ?? 0) + 1;
  try {
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(port, '127.0.0.1', () => console.log(`e2e server on http://127.0.0.1:${port}/`));
