import { describe, expect, it } from 'vitest';
import { charactersFrom, covered, decode, findBoxes, readLines, resample, type OcrModels, type Tensor } from '../src/ocr';

const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });

describe('charactersFrom', () => {
  it('reads the list, with quoted characters', () => {
    const many = Array.from({ length: 1000 }, (_, i) => `  - ${String.fromCodePoint(0xac00 + i)}`).join('\n');
    const list = charactersFrom(`PostProcess:\n  character_dict:\n  - '!'\n  - ''''\n  - "\\""\n  - '#'\n${many}\nOther: 1\n`);
    expect(list.slice(0, 5)).toEqual(['!', "'", '"', '#', '가']);
    expect(list).toHaveLength(1004);
  });

  it('refuses a file without the list', () => {
    expect(() => charactersFrom('nothing: here')).toThrow();
  });
});

describe('findBoxes', () => {
  it('finds each block of text, grown back to its full size, and skips faint ones', () => {
    const map = new Float32Array(100 * 40);
    const fill = (x0: number, y0: number, x1: number, y1: number, v: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) map[y * 100 + x] = v;
    };
    fill(10, 5, 50, 11, 0.9);
    fill(60, 5, 90, 11, 0.9);
    fill(10, 25, 50, 31, 0.3);
    const boxes = findBoxes(map, 100, 40);
    expect(boxes).toHaveLength(2);
    expect(boxes[0]!.x0).toBeLessThan(10);
    expect(boxes[0]!.y0).toBeLessThan(5);
    expect(boxes[0]!.x1).toBeGreaterThan(50);
    expect(boxes[0]!.x1).toBeLessThan(boxes[1]!.x0);
  });
});

/** What the reading model would answer for these classes, one for each step */
const steps = (classes: number[], count: number): Tensor => {
  const data = new Float32Array(classes.length * count);
  classes.forEach((c, i) => (data[i * count + c] = 1));
  return { data, dims: [1, classes.length, count] };
};

describe('decode', () => {
  it('joins repeated steps, keeps doubled characters, and reads the last class as a space', () => {
    // 가가 (blank between), space, 나
    const read = decode(steps([1, 1, 0, 1, 3, 2, 2], 4), ['가', '나']);
    expect(read.map((r) => r.text).join('')).toBe('가가 나');
    expect(read.map((r) => r.step)).toEqual([0, 3, 4, 5]);
  });
});

describe('covered', () => {
  const line = box(0, 0, 200, 20);
  it('is true only when known text runs over the whole line', () => {
    expect(covered(line, [box(2, 2, 100, 18), box(105, 2, 195, 18)])).toBe(true);
    // A filled in field after its label
    expect(covered(line, [box(2, 2, 60, 18)])).toBe(false);
    expect(covered(line, [box(80, 2, 195, 18)])).toBe(false);
    expect(covered(line, [box(2, 40, 195, 60)])).toBe(false);
    expect(covered(line, [])).toBe(false);
  });
});

describe('resample', () => {
  it('averages when shrinking, and gives blue, green and red in that order', () => {
    const data = new Uint8ClampedArray(8 * 4 * 4);
    for (let i = 0; i < 32; i++) data.set([i % 2 ? 255 : 0, 0, 51, 255], i * 4);
    const { data: out, dims } = resample({ data, width: 8, height: 4 }, box(0, 0, 8, 4), 2, 1, [0, 0, 0], [1, 1, 1]);
    expect(dims).toEqual([1, 3, 1, 2]);
    expect(out[0]).toBeCloseTo(0.2);
    expect(out[2]).toBe(0);
    // Half of the pixels are full: one taken alone would give 0 or 1
    expect(out[4]).toBeGreaterThan(0.35);
    expect(out[4]).toBeLessThan(0.65);
  });
});

describe('readLines', () => {
  /** Finds dark pixels, and reads every line as 가나 */
  const models: OcrModels = {
    find: async ({ data, dims }) => {
      const [, , h, w] = dims as [number, number, number, number];
      const map = new Float32Array(w * h);
      for (let i = 0; i < map.length; i++) map[i] = data[i]! < 0 ? 0.9 : 0;
      return { data: map, dims: [1, 1, h, w] };
    },
    read: async () => steps([1, 1, 0, 2, 2], 4),
    characters: ['가', '나'],
  };
  const picture = (height: number, tops: number[]) => {
    const data = new Uint8ClampedArray(200 * height * 4).fill(255);
    for (const top of tops) for (let y = top; y < top + 20; y++) for (let x = 20; x < 120; x++) data.set([0, 0, 0], (y * 200 + x) * 4);
    return { data, width: 200, height };
  };

  it('places the characters along the line, and leaves out what is known', async () => {
    const [line, ...rest] = await readLines(picture(200, [50]), models);
    expect(rest).toHaveLength(0);
    expect(line!.glyphs.map((g) => g.text).join('')).toBe('가나');
    expect(line!.glyphs[0]!.x0).toBe(line!.box.x0);
    expect(line!.glyphs[0]!.x1).toBe(line!.glyphs[1]!.x0);
    expect(line!.glyphs[1]!.x1).toBe(line!.box.x1);
    expect(line!.box.y0).toBeLessThan(51);
    expect(line!.box.y1).toBeGreaterThan(69);

    expect(await readLines(picture(200, [50]), models, { known: [box(18, 48, 122, 72)] })).toHaveLength(0);
  });

  it('reads a long picture in parts, and a line on the seam once and whole', async () => {
    // Parts are 1600 high and overlap by 160: this line is cut by the end of the first
    const lines = await readLines(picture(3000, [100, 1590, 2900]), models);
    expect(lines).toHaveLength(3);
    const seam = lines.find((l) => l.box.y1 > 1580 && l.box.y0 < 1620)!;
    expect(seam.box.y0).toBeLessThan(1591);
    expect(seam.box.y1).toBeGreaterThan(1609);
  });
});
