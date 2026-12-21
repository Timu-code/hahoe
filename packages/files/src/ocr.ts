/**
 * Reads the text in a picture, line by line, with two small models: one finds where text is, the other
 * reads each line. This file has everything around the models and no browser API, so the tests run it in
 * Node. Lines are taken to run level: a page photographed at an angle is not straightened first.
 */

export type Box = { x0: number; y0: number; x1: number; y1: number };
/** A character and where it is in the picture */
/** `exact`: its place is known from the font, not guessed from a picture */
export type Glyph = Box & { text: string; exact?: boolean };
export type TextLine = { box: Box; glyphs: Glyph[] };
/** RGBA, as a canvas gives it */
export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };
export type Tensor = { data: Float32Array; dims: readonly number[] };
export type OcrModels = {
  /** Finds text: how likely each pixel is text */
  find(input: Tensor): Promise<Tensor>;
  /** Reads a line: how likely each character is at each step from left to right */
  read(input: Tensor): Promise<Tensor>;
  /** The characters `read` knows, in its order */
  characters: readonly string[];
};
export type ReadOptions = {
  /** Places whose text is known already, as in a PDF. Lines they cover are found but not read again. */
  known?: readonly Box[];
  progress?: (done: number, total: number) => void;
};

/** The characters of the reading model, from the settings file it ships with (inference.yml) */
export function charactersFrom(yml: string): string[] {
  const start = yml.indexOf('character_dict:');
  const out: string[] = [];
  for (const line of yml.slice(start).split(/\r?\n/).slice(1)) {
    const item = /^ {2}- (.*)$/.exec(line)?.[1];
    if (item === undefined) break;
    if (/^'.*'$/.test(item)) out.push(item.slice(1, -1).replaceAll("''", "'"));
    else if (/^".*"$/.test(item)) out.push(JSON.parse(item) as string);
    else out.push(item);
  }
  if (start < 0 || out.length < 1000) throw new Error('The character list of the reading model is missing');
  return out;
}

/** For each output pixel, the input pixels it takes and how much of each. Wider when shrinking, so nothing is skipped. */
function kernel(from: number, size: number, out: number, limit: number) {
  const ratio = size / out;
  const reach = Math.max(1, ratio);
  return Array.from({ length: out }, (_, i) => {
    const centre = from + (i + 0.5) * ratio - 0.5;
    const at: number[] = [];
    const weight: number[] = [];
    let sum = 0;
    for (let p = Math.ceil(centre - reach); p <= Math.floor(centre + reach); p++) {
      const w = 1 - Math.abs(p - centre) / reach;
      if (w <= 0) continue;
      at.push(Math.min(limit - 1, Math.max(0, p)));
      weight.push(w);
      sum += w;
    }
    return { at, weight: weight.map((w) => w / sum) };
  });
}

/** A part of the picture at another size, as the models take it: blue, green, red planes, normalized */
export function resample(image: Pixels, part: Box, w: number, h: number, mean: readonly number[], std: readonly number[]): Tensor {
  const columns = kernel(part.x0, part.x1 - part.x0, w, image.width);
  const rows = kernel(part.y0, part.y1 - part.y0, h, image.height);
  const top = Math.min(...rows.map((r) => r.at[0]!));
  const bottom = Math.max(...rows.map((r) => r.at[r.at.length - 1]!));
  const out = new Float32Array(3 * w * h);
  const narrow = new Float32Array(w * (bottom - top + 1));
  for (let plane = 0; plane < 3; plane++) {
    const channel = 2 - plane;
    for (let y = top; y <= bottom; y++) {
      const line = y * image.width * 4 + channel;
      for (let x = 0; x < w; x++) {
        const { at, weight } = columns[x]!;
        let v = 0;
        for (let k = 0; k < at.length; k++) v += image.data[line + at[k]! * 4]! * weight[k]!;
        narrow[(y - top) * w + x] = v;
      }
    }
    for (let y = 0; y < h; y++) {
      const { at, weight } = rows[y]!;
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let k = 0; k < at.length; k++) v += narrow[(at[k]! - top) * w + x]! * weight[k]!;
        out[plane * w * h + y * w + x] = (v / 255 - mean[plane]!) / std[plane]!;
      }
    }
  }
  return { data: out, dims: [1, 3, h, w] };
}

/** Settings of the finding model (its inference.yml) */
const PIXEL = 0.2;
const REGION = 0.4;
const GROW = 1.4;

/** Joins the pixels that are likely text into boxes, and grows each back to the full height of its line */
export function findBoxes(likely: Float32Array, width: number, height: number): Box[] {
  const seen = new Uint8Array(width * height);
  const boxes: Box[] = [];
  const stack: number[] = [];
  const visit = (at: number) => {
    if (seen[at] || likely[at]! <= PIXEL) return;
    seen[at] = 1;
    stack.push(at);
  };
  for (let i = 0; i < seen.length; i++) {
    visit(i);
    if (!stack.length) continue;
    let [x0, x1, y0, y1, sum, count] = [width, 0, height, 0, 0, 0];
    while (stack.length) {
      const at = stack.pop()!;
      const x = at % width;
      const y = (at - x) / width;
      sum += likely[at]!;
      count++;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y + 1);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) visit(ny * width + nx);
      }
    }
    const w = x1 - x0;
    const h = y1 - y0;
    if (w < 3 || h < 3 || sum / count < REGION) continue;
    const grow = (w * h * GROW) / (2 * (w + h));
    boxes.push({ x0: Math.max(0, x0 - grow), y0: Math.max(0, y0 - grow), x1: Math.min(width, x1 + grow), y1: Math.min(height, y1 + grow) });
  }
  return boxes;
}

/** The characters of a line, each with the step it was read at */
export function decode({ data, dims }: Tensor, characters: readonly string[]): { text: string; step: number }[] {
  const [, steps, classes] = dims as [number, number, number];
  const out: { text: string; step: number }[] = [];
  let last = 0;
  for (let step = 0; step < steps; step++) {
    let best = 0;
    for (let c = 1; c < classes; c++) if (data[step * classes + c]! > data[step * classes + best]!) best = c;
    // 0 is "no character here"; the same character over neighbouring steps is one; the last class is a space
    if (best && best !== last) out.push({ text: characters[best - 1] ?? ' ', step });
    last = best;
  }
  return out;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** Whether the known text covers a line from end to end, but for gaps too short to hold a word */
export function covered(line: Box, known: readonly Box[]): boolean {
  const height = line.y1 - line.y0;
  const middle = (line.y0 + line.y1) / 2;
  const parts = known
    .filter((k) => k.y0 < middle && k.y1 > middle && overlap(line.x0, line.x1, k.x0, k.x1) > 0)
    .sort((a, b) => a.x0 - b.x0);
  let end = line.x0;
  for (const part of parts) {
    if (part.x0 - end > height) return false;
    end = Math.max(end, part.x1);
  }
  return parts.length > 0 && line.x1 - end <= height;
}

/** Rows of the picture looked at in one go. A long capture is read in parts that overlap by a few lines. */
const TILE = 1600;
const TILE_OVERLAP = 160;
/** Pixels the finding model gets for a part: small pictures are enlarged up to twice, big ones shrunk */
const TILE_PIXELS = 2_000_000;
const LINE_HEIGHT = 48;
/** A line this wide for its height is read in parts */
const LINE_WIDTH = 3200;

export async function readLines(image: Pixels, models: OcrModels, { known = [], progress }: ReadOptions = {}): Promise<TextLine[]> {
  const { width, height } = image;
  const boxes: Box[] = [];
  for (let top = 0; ; top += TILE - TILE_OVERLAP) {
    // A little more than fits is taken along, rather than read as a part of its own
    const bottom = height - top <= TILE * 1.25 ? height : top + TILE;
    const scale = Math.min(2, Math.sqrt(TILE_PIXELS / (width * (bottom - top))));
    const w = Math.ceil((width * scale) / 32) * 32;
    const h = Math.ceil(((bottom - top) * scale) / 32) * 32;
    const part = { x0: 0, y0: top, x1: width, y1: bottom };
    const map = await models.find(resample(image, part, w, h, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]));
    for (const b of findBoxes(map.data, w, h)) {
      const box = {
        x0: (b.x0 * width) / w,
        x1: (b.x1 * width) / w,
        y0: top + (b.y0 * (bottom - top)) / h,
        y1: top + (b.y1 * (bottom - top)) / h,
      };
      // A line in the overlap is found twice, and one of the two may be cut: the taller one stays
      const twin = boxes.findIndex(
        (o) =>
          overlap(o.y0, o.y1, box.y0, box.y1) > 0.5 * Math.min(o.y1 - o.y0, box.y1 - box.y0) &&
          overlap(o.x0, o.x1, box.x0, box.x1) > 0.5 * Math.min(o.x1 - o.x0, box.x1 - box.x0),
      );
      if (top === 0 || twin < 0) boxes.push(box);
      else if (box.y1 - box.y0 > boxes[twin]!.y1 - boxes[twin]!.y0) boxes[twin] = box;
    }
    if (bottom === height) break;
  }

  const unread = boxes.filter((box) => !covered(box, known));
  const lines: TextLine[] = [];
  for (const [i, box] of unread.entries()) {
    progress?.(i, unread.length);
    const glyphs = await readLine(image, box, models);
    const inside = (g: Glyph) => known.some((k) => k.x0 <= (g.x0 + g.x1) / 2 && k.x1 >= (g.x0 + g.x1) / 2 && k.y0 < (g.y0 + g.y1) / 2 && k.y1 > (g.y0 + g.y1) / 2);
    const fresh = glyphs.filter((g) => !inside(g));
    if (fresh.some((g) => g.text.trim())) lines.push({ box, glyphs: fresh });
  }
  progress?.(unread.length, unread.length);
  return lines;
}

async function readLine(image: Pixels, box: Box, models: OcrModels): Promise<Glyph[]> {
  const height = box.y1 - box.y0;
  const widest = (LINE_WIDTH * height) / LINE_HEIGHT;
  const parts = Math.ceil((box.x1 - box.x0) / widest);
  const glyphs: Glyph[] = [];
  for (let p = 0; p < parts; p++) {
    const x0 = box.x0 + (p * (box.x1 - box.x0)) / parts;
    const x1 = box.x0 + ((p + 1) * (box.x1 - box.x0)) / parts;
    const w = Math.max(16, Math.round((LINE_HEIGHT * (x1 - x0)) / height));
    const half = [0.5, 0.5, 0.5];
    const result = await models.read(resample(image, { ...box, x0, x1 }, w, LINE_HEIGHT, half, half));
    const read = decode(result, models.characters);
    // Each character reaches halfway to its neighbours, and the first and last to the ends of the line
    const steps = result.dims[1]!;
    const at = (step: number) => x0 + ((step + 0.5) * (x1 - x0)) / steps;
    read.forEach(({ text, step }, i) => {
      const before = read[i - 1];
      const after = read[i + 1];
      glyphs.push({ text, x0: before ? at((before.step + step) / 2) : x0, x1: after ? at((step + after.step) / 2) : x1, y0: box.y0, y1: box.y1 });
    });
  }
  return glyphs;
}
