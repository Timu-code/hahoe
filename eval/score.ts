/**
 * Scoring shared by the evaluation sets (run.ts for our own sets, kdpii.ts for KDPII).
 * Only detections of the types masked by default (DEFAULT_TYPES) count.
 * The report is in Korean; its column names are given in brackets.
 *   caught (다 가림)           every character of the gold value is masked
 *   partial (일부만 가림)      only some characters are masked, so the rest still leaks
 *   missed (놓침)              nothing is masked
 *   false positive (잘못 가림)  a masked span that overlaps no gold value and no other personal data
 */
import { detectAll, type Detector } from '@hahoe/core';
import { DEFAULT_TYPES, label } from '@hahoe/ko';

/** A place that must be masked */
export interface Gold {
  type: string;
  start: number;
  end: number;
}

export interface EvalDoc {
  id: string;
  text: string;
  gold: Gold[];
  /** Other personal data that Hahoe does not mask by default. Masking it is not counted as a false positive. */
  other?: { start: number; end: number }[];
}

export type Status = 'caught' | 'partial' | 'missed';

export interface Occurrence {
  doc: string;
  type: string;
  value: string;
  start: number;
  end: number;
  status: Status;
}

export interface ModeResult {
  mode: string;
  occurrences: Occurrence[];
  falsePositives: { doc: string; type: string; value: string; start: number; end: number }[];
  /** Letters and digits masked around a value although they are not a part of it */
  spill: number;
  ms: number;
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && b.start < a.end;

export async function runMode(mode: string, docs: readonly EvalDoc[], detectors: Detector[], types = DEFAULT_TYPES): Promise<ModeResult> {
  const result: ModeResult = { mode, occurrences: [], falsePositives: [], spill: 0, ms: 0 };
  for (const doc of docs) {
    const t0 = performance.now();
    const spans = (await detectAll(doc.text, detectors)).filter((s) => types.has(s.type));
    result.ms += performance.now() - t0;
    for (const g of doc.gold) {
      let covered = 0;
      for (let i = g.start; i < g.end; i++) if (spans.some((s) => s.start <= i && i < s.end)) covered++;
      const status: Status = covered === g.end - g.start ? 'caught' : covered > 0 ? 'partial' : 'missed';
      const value = doc.text.slice(g.start, g.end);
      result.occurrences.push({ doc: doc.id, type: g.type, value, start: g.start, end: g.end, status });
    }
    for (const s of spans) {
      const near = [...doc.gold, ...(doc.other ?? [])].filter((g) => overlaps(s, g));
      if (near.length > 0) {
        for (let i = s.start; i < s.end; i++) if (/[\p{L}\p{N}]/u.test(doc.text[i]!) && !near.some((g) => g.start <= i && i < g.end)) result.spill++;
        continue;
      }
      result.falsePositives.push({ doc: doc.id, type: s.type, value: doc.text.slice(s.start, s.end), start: s.start, end: s.end });
    }
  }
  return result;
}

const pct = (n: number, d: number) => (d === 0 ? '-' : `${((100 * n) / d).toFixed(1)}%`);
const count = (r: ModeResult, s: Status) => r.occurrences.filter((o) => o.status === s).length;

/** A value may go over the end of a line, which would end the item of the list */
const oneLine = (value: string) => value.replace(/\s+/g, ' ');

/**
 * Markdown report: totals per mode, catches per type, then what the last mode (rules + model) missed
 * and masked wrongly. `limit` caps those two lists for large sets.
 */
export function report(title: string, intro: string[], results: ModeResult[], limit = Infinity): string {
  const total = results[0]!.occurrences.length;
  const lines: string[] = [`# 평가 결과: ${title}`, '', ...intro, ''];
  lines.push('| 방식 | 다 가림 | 일부만 가림 | 놓침 | 잘못 가림 |', '|---|---:|---:|---:|---:|');
  for (const r of results) {
    lines.push(
      `| ${r.mode} | ${pct(count(r, 'caught'), total)} (${count(r, 'caught')}) | ${count(r, 'partial')} | ${count(r, 'missed')} | ${r.falsePositives.length} |`,
    );
  }

  lines.push('', '## 종류별', '', '칸은 다 가린 곳 / 가릴 곳이다.', '');
  lines.push(`| 종류 | 가릴 곳 | ${results.map((r) => r.mode).join(' | ')} |`);
  lines.push(`|---|---:|${results.map(() => '---:').join('|')}|`);
  // Most frequent types first, so the rows that move the totals are at the top.
  const totals = new Map<string, number>();
  for (const o of results[0]!.occurrences) totals.set(o.type, (totals.get(o.type) ?? 0) + 1);
  const types = [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [t, n] of types) {
    const cells = results.map((r) => `${r.occurrences.filter((o) => o.type === t && o.status === 'caught').length}/${n}`);
    lines.push(`| ${label(t)} (${t}) | ${n} | ${cells.join(' | ')} |`);
  }

  const best = results.at(-1)!;
  const misses = best.occurrences.filter((o) => o.status !== 'caught');
  lines.push('', `## ${best.mode}: 다 가리지 못한 곳`, '');
  if (misses.length === 0) lines.push('없음');
  for (const o of misses.slice(0, limit)) {
    lines.push(`- \`${o.doc}\` ${label(o.type)} "${oneLine(o.value)}": ${o.status === 'partial' ? '일부만 가림' : '놓침'}`);
  }
  if (misses.length > limit) lines.push(`- 외 ${misses.length - limit}곳`);
  lines.push('', `## ${best.mode}: 잘못 가린 곳`, '');
  if (best.falsePositives.length === 0) lines.push('없음');
  for (const f of best.falsePositives.slice(0, limit)) lines.push(`- \`${f.doc}\` ${label(f.type)} "${oneLine(f.value)}"`);
  if (best.falsePositives.length > limit) lines.push(`- 외 ${best.falsePositives.length - limit}곳`);
  return lines.join('\n') + '\n';
}
