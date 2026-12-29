/**
 * Zip archives, as DOCX and HWPX files are: reading their entries, and writing a copy with some entries
 * changed or left out. Entries that stay are copied as they are, without unpacking them.
 */

export type ZipEntry = {
  name: string;
  /** The name as stored, so a copy keeps it byte for byte */
  rawName: Uint8Array;
  versionMadeBy: number;
  versionNeeded: number;
  flags: number;
  method: number;
  time: number;
  date: number;
  crc: number;
  compressed: number;
  size: number;
  internal: number;
  external: number;
  offset: number;
};

/** An entry would unpack to more than its budget allows */
export class ZipTooBig extends Error {}
/** Not a zip this reader understands */
export class ZipBroken extends Error {}

export type Budget = { left: number };

/** The entries of a zip, from its central directory at the end */
export function readZip(bytes: Uint8Array<ArrayBuffer>): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new ZipBroken();
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const names = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new ZipBroken();
    const nameLength = view.getUint16(at + 28, true);
    const rawName = bytes.slice(at + 46, at + 46 + nameLength);
    const name = names.decode(rawName);
    entries.set(name, {
      name,
      rawName,
      versionMadeBy: view.getUint16(at + 4, true),
      versionNeeded: view.getUint16(at + 6, true),
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      time: view.getUint16(at + 12, true),
      date: view.getUint16(at + 14, true),
      crc: view.getUint32(at + 16, true),
      compressed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      internal: view.getUint16(at + 36, true),
      external: view.getUint32(at + 38, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  // Entries that share their bytes, which a copy would hold as often as they are named
  if ([...entries.values()].reduce((n, e) => n + e.compressed, 0) > bytes.length) throw new ZipBroken();
  return entries;
}

/** The stored bytes of an entry, still compressed */
function stored(bytes: Uint8Array<ArrayBuffer>, entry: ZipEntry): Uint8Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = entry.offset;
  if (at + 30 > bytes.length || view.getUint32(at, true) !== 0x04034b50) throw new ZipBroken();
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const data = bytes.subarray(start, start + entry.compressed);
  if (data.length !== entry.compressed) throw new ZipBroken();
  return data;
}

export async function unpack(bytes: Uint8Array<ArrayBuffer>, entry: ZipEntry, budget: Budget): Promise<Uint8Array<ArrayBuffer>> {
  if (entry.flags & 1) throw new ZipBroken(); // encrypted
  const data = stored(bytes, entry);
  if (entry.method === 0) {
    if (data.length > budget.left) throw new ZipTooBig();
    budget.left -= data.length;
    return data;
  }
  if (entry.method === 8) return inflate(data, budget);
  throw new ZipBroken();
}

/** Inflates a deflated entry, stopping as soon as it grows past the budget */
async function inflate(data: Uint8Array<ArrayBuffer>, budget: Budget): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > budget.left) throw new ZipTooBig();
      parts.push(value);
    }
  } catch (err) {
    reader.cancel().catch(() => {});
    throw err instanceof ZipTooBig ? err : new ZipBroken();
  }
  budget.left -= size;
  return join(parts, size);
}

export function join(parts: Uint8Array[], size = parts.reduce((n, p) => n + p.length, 0)): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

async function deflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * A copy of the zip in `bytes`, in the same order (so an HWPX keeps its mimetype first). An entry in
 * `changed` gets those contents, an entry in `removed` is left out, and the rest are copied as stored.
 */
export async function rewriteZip(
  bytes: Uint8Array<ArrayBuffer>,
  entries: Map<string, ZipEntry>,
  changed: Map<string, Uint8Array<ArrayBuffer>>,
  removed: ReadonlySet<string> = new Set(),
  renamed: ReadonlyMap<string, string> = new Map(),
): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  const kept = [...entries.values()].filter((e) => !removed.has(e.name)).sort((a, b) => a.offset - b.offset);
  for (const entry of kept) {
    const contents = changed.get(entry.name);
    const newName = renamed.get(entry.name);
    const rawName = newName === undefined ? entry.rawName : new TextEncoder().encode(newName);
    let { method, crc, size, flags } = entry;
    let data: Uint8Array<ArrayBuffer>;
    if (contents) {
      // A stored entry stays stored: the mimetype of an HWPX has to be
      data = method === 0 ? contents : await deflate(contents);
      if (method !== 0) method = 8;
      crc = crc32(contents);
      size = contents.length;
      flags &= ~0x0009; // neither encrypted nor followed by a data descriptor
    } else {
      data = stored(bytes, entry);
      flags &= ~0x0008; // the sizes are in the header now
    }
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, entry.versionNeeded, true);
    local.setUint16(6, flags, true);
    local.setUint16(8, method, true);
    local.setUint16(10, entry.time, true);
    local.setUint16(12, entry.date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, size, true);
    local.setUint16(26, rawName.length, true);
    parts.push(new Uint8Array(local.buffer), rawName, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, entry.versionMadeBy, true);
    central.setUint16(6, entry.versionNeeded, true);
    central.setUint16(8, flags, true);
    central.setUint16(10, method, true);
    central.setUint16(12, entry.time, true);
    central.setUint16(14, entry.date, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, size, true);
    central.setUint16(28, rawName.length, true);
    central.setUint16(36, entry.internal, true);
    central.setUint32(38, entry.external, true);
    central.setUint32(42, offset, true);
    directory.push(new Uint8Array(central.buffer), rawName);
    offset += 30 + rawName.length + data.length;
  }
  const directorySize = directory.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, kept.length, true);
  end.setUint16(10, kept.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return join([...parts, ...directory, new Uint8Array(end.buffer)]);
}
