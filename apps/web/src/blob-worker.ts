/**
 * Start a worker of this page inside a blob URL. `url` is its address as Vite gives it (?worker&url).
 * A worker loaded from its own URL takes its CSP from its HTTP response, and GitHub Pages sends none:
 * the policy only lives in this page's <meta> tag. A blob worker inherits the page's policy instead,
 * so connect-src 'self' keeps covering the code that sees the text.
 *
 * In the build the blob holds the worker code itself, fetched by this page. Firefox does not send a
 * blob worker's imports through the service worker, so importing the script from the blob fails offline.
 * This works because the built worker is a single file with no relative imports (the end-to-end tests
 * would catch a change). The dev server splits the worker into modules with root-relative imports,
 * which a blob URL cannot resolve, so in dev the blob imports the script instead.
 */
export async function startWorker(url: string, name: string): Promise<Worker> {
  const src = new URL(url, document.baseURI).href;
  let code = `import ${JSON.stringify(src)};\n`;
  if (import.meta.env.PROD) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Could not load the ${name} worker (HTTP ${res.status})`);
    code = await res.text();
  }
  const blob = new Blob([code], { type: 'text/javascript' });
  return new Worker(URL.createObjectURL(blob), { type: 'module', name: `hahoe-${name}` });
}

/** ONNX Runtime starts each thread as `new Worker(address of this script)`: give it the script itself instead */
export async function startThreadsFromBlob(script: URL): Promise<void> {
  const res = await fetch(script);
  if (!res.ok) throw new Error(`Could not load the runtime (HTTP ${res.status})`);
  const blob = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
  const FromAddress = globalThis.Worker;
  globalThis.Worker = class extends FromAddress {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(String(url) === script.href ? blob : url, options);
    }
  };
}
