import type { XZ } from '../../../../../core/data.ts';

export interface Block { at: XZ; yaw: number; hw: number; hl: number; fear?: number }

export interface Ground {
  solid(p: XZ): boolean;
  fenced?(a: XZ, b: XZ): boolean;
  rough?(p: XZ): number;
}

const BODY = 0.35;

interface Framed { x: number; z: number; c: number; s: number; hw: number; hl: number; fear: number }
const frame = (b: Block): Framed => ({ x: b.at[0], z: b.at[1], c: Math.cos(b.yaw), s: Math.sin(b.yaw), hw: b.hw, hl: b.hl, fear: b.fear ?? 0 });

function gap(b: Framed, x: number, z: number) {
  const dx = x - b.x, dz = z - b.z, r = Math.abs(dx * b.c - dz * b.s) - b.hw, f = Math.abs(dx * b.s + dz * b.c) - b.hl;
  return r > 0 || f > 0 ? Math.hypot(Math.max(r, 0), Math.max(f, 0)) : Math.max(r, f);
}

export const gapTo = (b: Block, p: XZ) => gap(frame(b), p[0], p[1]);

export function pathLength(pts: readonly XZ[]) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

export function findPath(a: XZ, b: XZ, blocks: readonly Block[], ground: Ground, pad = 7): XZ[] | null {
  const B = blocks.map(frame);
  const keep = B.map((q) => Math.min(BODY, gap(q, a[0], a[1]) - 0.05, gap(q, b[0], b[1]) - 0.05));
  const dread = B.map((q) => Math.min(q.fear, Math.max(0, gap(q, a[0], a[1]))));
  const free = (x: number, z: number) => {
    for (let i = 0; i < B.length; i++) if (gap(B[i], x, z) < keep[i]) return false;
    return !ground.solid([x, z]);
  };
  const heat = (x: number, z: number) => {
    let h = 0;
    for (let i = 0; i < B.length; i++) if (dread[i] > 0) { const g = gap(B[i], x, z); if (g < dread[i]) h += (dread[i] - g) * 6; }
    return h;
  };
  const line = (p: XZ, q: XZ, calm: boolean) => {
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.3));
    for (let i = 1; i < n; i++) {
      const x = p[0] + ((q[0] - p[0]) * i) / n, z = p[1] + ((q[1] - p[1]) * i) / n;
      if (!free(x, z) || (calm && (heat(x, z) > 0 || (ground.rough?.([x, z]) ?? 0) > 0))) return false;
    }
    return !ground.fenced?.(p, q);
  };
  if (line(a, b, true)) return [a, b];

  const span = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) + pad * 2, step = Math.max(0.5, span / 70);
  const x0 = Math.min(a[0], b[0]) - pad, z0 = Math.min(a[1], b[1]) - pad;
  const W = Math.ceil((Math.abs(a[0] - b[0]) + pad * 2) / step) + 1, H = Math.ceil((Math.abs(a[1] - b[1]) + pad * 2) / step) + 1;
  const cell = (p: XZ) => Math.round((p[1] - z0) / step) * W + Math.round((p[0] - x0) / step);
  const pos = (i: number): XZ => [x0 + (i % W) * step, z0 + Math.floor(i / W) * step];
  const start = cell(a), end = cell(b);
  const cost = new Float32Array(W * H).fill(-1), g = new Float64Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1);
  const weight = (i: number) => {
    if (cost[i] >= 0) return cost[i];
    const p = pos(i);
    return (cost[i] = i === start || i === end || free(p[0], p[1]) ? 1 + heat(p[0], p[1]) + (ground.rough?.(p) ?? 0) : 0);
  };
  const heap: [number, number][] = [[0, start]];
  const push = (e: [number, number]) => {
    let i = heap.push(e) - 1;
    while (i > 0) { const u = (i - 1) >> 1; if (heap[u][0] <= e[0]) break; heap[i] = heap[u]; i = u; }
    heap[i] = e;
  };
  const pop = () => {
    const top = heap[0], e = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
        if (heap[k][0] >= e[0]) break;
        heap[i] = heap[k]; i = k;
      }
      heap[i] = e;
    }
    return top;
  };
  const ex = end % W, ez = Math.floor(end / W);
  g[start] = 0;
  let found = false;
  for (let n = 0; heap.length && n < 9000; n++) {
    const [f, i] = pop();
    if (i === end) { found = true; break; }
    const cx = i % W, cz = Math.floor(i / W);
    if (f > g[i] + Math.hypot(cx - ex, cz - ez) * step + 1e-3) continue;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const j = nz * W + nx, w = weight(j);
      if (!w || (dx && dz && (!weight(cz * W + nx) || !weight(nz * W + cx)))) continue;
      const ng = g[i] + (dx && dz ? 1.414 : 1) * step * w;
      if (ng >= g[j] || ground.fenced?.(pos(i), pos(j))) continue;
      g[j] = ng; from[j] = i;
      push([ng + Math.hypot(nx - ex, nz - ez) * step, j]);
    }
  }
  if (!found) return null;
  const raw: XZ[] = [b];
  for (let i = from[end]; i >= 0 && i !== start; i = from[i]) raw.push(pos(i));
  raw.push(a); raw.reverse();
  const toll = (p: XZ, q: XZ) => {
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    let t = 0;
    for (let i = 0; i < n; i++) { const x = p[0] + ((q[0] - p[0]) * (i + 0.5)) / n, z = p[1] + ((q[1] - p[1]) * (i + 0.5)) / n; t = Math.max(t, heat(x, z) + (ground.rough?.([x, z]) ?? 0)); }
    return t;
  };
  const out: XZ[] = [a];
  for (let i = 0; i < raw.length - 1;) {
    let j = Math.min(raw.length - 1, i + 1), worst = toll(raw[i], raw[j]);
    for (let k = j + 1; k < raw.length; k++) {
      worst = Math.max(worst, toll(raw[k - 1], raw[k]));
      if (line(raw[i], raw[k], false) && toll(raw[i], raw[k]) <= worst + 0.3) j = k;
      else if (k - j > 4) break;
    }
    out.push(raw[j]); i = j;
  }
  return out;
}
