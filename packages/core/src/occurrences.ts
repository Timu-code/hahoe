/**
 * Every place each value occurs in the text, overlapping places included, found in one pass
 * (Aho–Corasick) instead of one search per value.
 * Positions are UTF-16 indexes, as `String.prototype.indexOf` gives them, ascending for each value.
 * Values must be distinct and not empty.
 */
export function occurrences(text: string, values: readonly string[]): number[][] {
  // The trie of the values. An edge is the key node * 65536 + UTF-16 code unit.
  const next = new Map<number, number>();
  const edges: number[][] = [[]]; // code units leaving each node, to walk the trie breadth first
  const ends: number[] = [-1]; // the value that ends at each node, or -1
  values.forEach((value, vi) => {
    let node = 0;
    for (let i = 0; i < value.length; i++) {
      const c = value.charCodeAt(i);
      let child = next.get(node * 65536 + c);
      if (child === undefined) {
        child = ends.length;
        ends.push(-1);
        edges.push([]);
        next.set(node * 65536 + c, child);
        edges[node]!.push(c);
      }
      node = child;
    }
    ends[node] = vi;
  });

  // fail: the node of the longest proper suffix that is also in the trie.
  // out: the nearest node along the fail links where a value ends (0 if none).
  const fail = new Int32Array(ends.length);
  const out = new Int32Array(ends.length);
  const queue = [0];
  for (let q = 0; q < queue.length; q++) {
    const node = queue[q]!;
    for (const c of edges[node]!) {
      const child = next.get(node * 65536 + c)!;
      if (node !== 0) {
        let f = fail[node]!;
        while (f !== 0 && !next.has(f * 65536 + c)) f = fail[f]!;
        fail[child] = next.get(f * 65536 + c) ?? 0;
      }
      const f = fail[child]!;
      out[child] = ends[f]! >= 0 ? f : out[f]!;
      queue.push(child);
    }
  }

  const found: number[][] = values.map(() => []);
  let node = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    let to = next.get(node * 65536 + c);
    while (to === undefined && node !== 0) {
      node = fail[node]!;
      to = next.get(node * 65536 + c);
    }
    node = to ?? 0;
    for (let n = ends[node]! >= 0 ? node : out[node]!; n !== 0; n = out[n]!) {
      const vi = ends[n]!;
      found[vi]!.push(i + 1 - values[vi]!.length);
    }
  }
  return found;
}
