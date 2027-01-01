
export interface Pass {
  w: number; h: number; rooms: number; R: ArrayLike<number>; reach: ArrayLike<number>;
  gap: Uint8Array; sp: Int32Array; part: Int32Array;
  up: Int32Array; labels: number;
  sizes: Int32Array;
  edges: Map<number, number[]>;
}

export const passOf = (w: number, h: number, rooms: number, R: ArrayLike<number>, reach: ArrayLike<number>, gap: Uint8Array, sp: Int32Array, part: Int32Array): Pass =>
  ({ w, h, rooms, R, reach, gap, sp, part, up: new Int32Array(256), labels: 1, sizes: new Int32Array(256), edges: new Map() });

function root(up: Int32Array, a: number) { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; }
function edge(edges: Map<number, number[]>, a: number, b: number, e: number) {
  const key = a < b ? a * 65536 + b : b * 65536 + a, l = edges.get(key);
  if (l) l.push(e); else edges.set(key, [e]);
}
function grow(a: Int32Array) { const b = new Int32Array(a.length * 2); b.set(a); return b; }

export function forward(P: Pass, j0: number, j1: number) {
  const { w, h, rooms, R, reach, gap, sp, part, edges } = P;
  let up = P.up, sizes = P.sizes, labels = P.labels;
  for (let j = j0; j < j1; j++) {
    const rim = j === 0 || j === h - 1, row = j * w;
    for (let i = 0; i < w;) {
      const r = R[row + i];
      if (r < 0 || r >= rooms) { i++; continue; }
      const o = r * 5, from = i;
      let n = 0;
      do {
        const k = row + i;
        if (!rim && i !== 0 && i !== w - 1 && reach[k]) {
          n++;
          const L = gap[k - 1], U = gap[k - w], m = 1 + (L < U ? L : U);
          gap[k] = m > 12 ? 12 : m;
          if (L) {
            const a0 = part[k - 1];
            part[k] = a0; sizes[a0]++;
            if (U && part[k - w] !== a0) { const a = root(up, a0), b = root(up, part[k - w]); if (a !== b) up[a > b ? a : b] = a > b ? b : a; }
            if (i === from) edge(edges, r, R[k - 1], k * 2);
          } else if (U) { part[k] = part[k - w]; sizes[part[k]]++; }
          else {
            if (labels === up.length) { up = P.up = grow(up); sizes = P.sizes = grow(sizes); }
            up[labels] = labels; sizes[labels] = 1; part[k] = labels++;
          }
          if (U && R[k - w] !== r) edge(edges, r, R[k - w], k * 2 + 1);
        }
        i++;
      } while (i < w && R[row + i] === r);
      if (from < sp[o]) sp[o] = from;
      if (j < sp[o + 1]) sp[o + 1] = j;
      if (i - 1 > sp[o + 2]) sp[o + 2] = i - 1;
      if (j > sp[o + 3]) sp[o + 3] = j;
      sp[o + 4] += n;
    }
  }
  P.labels = labels;
}

export function settle(P: Pass) {
  const { up, sizes, labels } = P, out = new Int32Array(labels);
  for (let a = 1; a < labels; a++) { up[a] = root(up, a); out[up[a]] += sizes[a]; }
  return out;
}

export function backward(P: Pass, j1: number, j0: number) {
  const { w, gap, part, up } = P;
  for (let k = (j1 + 1) * w - 1, end = j0 * w; k >= end; k--) {
    const v = gap[k];
    if (!v) continue;
    part[k] = up[part[k]];
    if (v > 1) { const A = gap[k + 1], B = gap[k + w], m = 1 + (A < B ? A : B); if (m < v) gap[k] = m; }
  }
}

export function bestCells(w: number, R: ArrayLike<number>, gap: Uint8Array, part: Int32Array, sp: Int32Array, r: number): number[] {
  const o = r * 5, out = [0, -1];
  let at = -1;
  for (let j = sp[o + 1]; j <= sp[o + 3]; j++) for (let i = sp[o], k = j * w + i; i <= sp[o + 2]; i++, k++) {
    const g = gap[k];
    if (!g || R[k] !== r) continue;
    if (out[1] < 0 || g > gap[out[1]]) out[1] = k;
    const t = part[k];
    if (at < 0 || out[at] !== t) {
      at = 2;
      while (at < out.length && out[at] !== t) at += 2;
      if (at === out.length) { out.push(t, k); continue; }
    }
    if (g > gap[out[at + 1]]) out[at + 1] = k;
  }
  return out;
}
export function bestOn(cells: number[], part: number) {
  for (let i = 0; i < cells.length; i += 2) if (cells[i] === part) return cells[i + 1];
  return -1;
}
