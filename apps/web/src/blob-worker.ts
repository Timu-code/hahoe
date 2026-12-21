const blobs = new Map<string, Promise<string>>();

/** The blob address of a script of this page, made once however often it is started */
export function blobOf(src: string): Promise<string> {
  let blob = blobs.get(src);
  if (!blob) {
    blob = fetch(src).then(async (res) => {
      if (!res.ok) throw new Error(`Could not load ${src} (HTTP ${res.status})`);
      return URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
    });
    blobs.set(src, blob);
    // The next start tries again
    blob.catch(() => blobs.delete(src));
  }
  return blob;
}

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
  const blob = import.meta.env.PROD
    ? await blobOf(src)
    : URL.createObjectURL(new Blob([`import ${JSON.stringify(src)};\n`], { type: 'text/javascript' }));
  return new Worker(blob, { type: 'module', name: `hahoe-${name}` });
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
