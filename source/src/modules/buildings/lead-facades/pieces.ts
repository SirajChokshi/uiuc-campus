import { clipTriangles, grow, SLACK, type Clipped, type InsetCut, type Run } from '../../../core/insets.ts';

export const VERTS = 40_000, INDICES = 60_000;

export function whole<T>(g: Generator<void, T>): T {
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

export function* inPieces(n: number, size: number, each: (a: number, b: number) => void): Generator<void> {
  for (let a = 0; a < n; a += size) {
    if (a) yield;
    each(a, Math.min(n, a + size));
  }
}

export function* clipInPieces(cuts: readonly InsetCut[], f: Float32Array, idx: Uint32Array, ranges: readonly (readonly [number, number])[], size = 3_000): Generator<void, { c: Clipped; idx: Uint32Array } | null> {
  const base = Math.floor(f.length / 10);
  if (idx.length <= size || new Set(cuts).size < cuts.length) {
    const c = clipTriangles(cuts, f, 10, idx, ranges);
    return c && { c, idx: Uint32Array.from(c.idx) };
  }
  const U = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const c of cuts) for (let k = 0; k < 3; k++) { U[k] = Math.min(U[k], c.box[k] - SLACK); U[k + 3] = Math.max(U[k + 3], c.box[k + 3] + SLACK); }
  const out: Clipped = { idx: [], base, adds: [], runs: [], ranges: [] }, parts: Uint32Array[] = [];
  let next = base, hit = false, done = 0, n = 0;
  const put = (a: Uint32Array) => { if (a.length) { parts.push(a); n += a.length; } };
  for (const [from, to] of ranges) {
    const start = n, gone = new Map<InsetCut, Uint32Array[]>();
    const end = from + Math.max(0, Math.floor((to - from) / 3)) * 3;
    for (let a = from; a < end; a += size) {
      if (done >= size) { done = 0; yield; }
      const b = Math.min(end, a + size);
      const near = meets(U, f, idx, a, b);
      done += near ? b - a : (b - a) / 8;
      const c = near ? clipTriangles(cuts, f, 10, idx, [[a, b]], undefined, next) : null;
      if (!c) { put(idx.subarray(a, b)); continue; }
      hit = true;
      next += c.adds.length / 5;
      for (let i = 0; i < c.adds.length; i++) out.adds.push(c.adds[i]);
      const all = Uint32Array.from(c.idx);
      put(all.subarray(0, c.runs[0]?.start ?? all.length));
      for (const r of c.runs) {
        let g = gone.get(r.cut);
        if (!g) gone.set(r.cut, (g = []));
        g.push(all.subarray(r.start, r.end));
      }
    }
    if (gone.size) for (const cut of cuts) {
      const g = gone.get(cut);
      if (!g) continue;
      const run: Run = { cut, start: n, end: n };
      for (const a of g) put(a);
      run.end = n; out.runs.push(run);
    }
    out.ranges.push([start, n]);
  }
  if (!hit) return null;
  const all = new Uint32Array(n);
  let o = 0;
  for (const a of parts) { all.set(a, o); o += a.length; }
  return { c: out, idx: all };
}

export function* growInPieces<T extends Float32Array | Uint8Array | Int16Array>(src: T, stride: number, c: Clipped, flat = 0, unit = -1, size = VERTS): Generator<void, T> {
  const n = c.adds.length / 5;
  if (c.base <= size) return grow(src, stride, c, flat, unit);
  const out = new (src.constructor as new (n: number) => T)((c.base + n) * stride);
  yield* inPieces(c.base * stride, size * stride, (a, b) => out.set(src.subarray(a, b), a));
  const few = 2000, some = new (src.constructor as new (n: number) => T)(few * 3 * stride);
  for (let i = 0; i < n; i += few) {
    yield;
    const k = Math.min(few, n - i), adds = c.adds.slice(i * 5, (i + k) * 5);
    for (let j = 0; j < k; j++) for (let q = 0; q < 3; q++) {
      const v = adds[j * 5 + q] * stride, w = j * 3 + q;
      some.set(src.subarray(v, v + stride), w * stride); adds[j * 5 + q] = w;
    }
    const made = grow(some, stride, { ...c, base: k * 3, adds }, flat, unit);
    out.set(made.subarray(k * 3 * stride), (c.base + i) * stride);
  }
  return out;
}

function meets(U: number[], f: Float32Array, idx: Uint32Array, a: number, b: number) {
  for (let i = a; i < b; i += 3) {
    const A = idx[i] * 10, B = idx[i + 1] * 10, C = idx[i + 2] * 10;
    let k = 0;
    for (; k < 3; k++) {
      const p = f[A + k], q = f[B + k], r = f[C + k];
      if (Math.max(p, q, r) < U[k] || Math.min(p, q, r) > U[k + 3]) break;
    }
    if (k === 3) return true;
  }
  return false;
}
