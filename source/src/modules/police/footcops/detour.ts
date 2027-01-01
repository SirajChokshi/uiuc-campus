import type { XZ } from '../../../core/data.ts';
import { Heap, Path } from '../nav.ts';

export interface Block { x: number; z: number; fx: number; fz: number; hl: number; hw: number }

export function block(x: number, z: number, yaw: number, width: number, length: number, pad = 0.42): Block {
  return { x, z, fx: -Math.sin(yaw), fz: -Math.cos(yaw), hl: length / 2 + pad, hw: width / 2 + pad };
}

export function inside(b: Block, x: number, z: number, grow = 0) {
  const ox = x - b.x, oz = z - b.z;
  return Math.abs(ox * b.fx + oz * b.fz) < b.hl + grow && Math.abs(-ox * b.fz + oz * b.fx) < b.hw + grow;
}

export function meets(b: Block, x: number, z: number, dx: number, dz: number, max: number, grow = 0) {
  const ox = x - b.x, oz = z - b.z;
  let t0 = 0, t1 = max;
  for (let k = 0; k < 2; k++) {
    const o = k ? -ox * b.fz + oz * b.fx : ox * b.fx + oz * b.fz, d = k ? -dx * b.fz + dz * b.fx : dx * b.fx + dz * b.fz, h = (k ? b.hw : b.hl) + grow;
    if (Math.abs(d) < 1e-9) { if (Math.abs(o) >= h) return Infinity; continue; }
    let a = (-h - o) / d, c = (h - o) / d;
    if (a > c) { const s = a; a = c; c = s; }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return Infinity;
  }
  return t0;
}

export interface Around {
  open(x: number, z: number): boolean;
  cost?(x: number, z: number): number;
  link?(ax: number, az: number, bx: number, bz: number): boolean;
}

export interface Round { pts: XZ[]; whole: boolean }

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export function round(G: Around, ax: number, az: number, bx: number, bz: number, cell = 0.5, pad = 6, budget = 900): Round {
  const L = Math.hypot(bx - ax, bz - az) || 1e-6, ux = (bx - ax) / L, uz = (bz - az) / L;
  const back = Math.ceil((pad * 0.6) / cell), side = Math.ceil(pad / cell), len = Math.max(1, Math.round(L / cell));
  const W = len + back + Math.ceil(3 / cell) + 1, H = side * 2 + 1, N = W * H;
  const cu = L / len;
  const X = (i: number, j: number) => ax + ux * (i - back) * cu - uz * (j - side) * cell;
  const Z = (i: number, j: number) => az + uz * (i - back) * cu + ux * (j - side) * cell;
  const state = new Uint8Array(N), g = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1);
  const S = side * W + back, T = side * W + back + len;
  state[S] = state[T] = 1;
  const ok = (c: number) => { if (!state[c]) { const i = c % W; state[c] = G.open(X(i, (c - i) / W), Z(i, (c - i) / W)) ? 1 : 2; } return state[c] !== 2; };
  const ti = back + len;
  const h = (i: number, j: number) => { const a = Math.abs(i - ti), b = Math.abs(j - side); return Math.max(a, b) + 0.414 * Math.min(a, b); };
  const heap = new Heap();
  g[S] = 0; heap.push(S, h(back, side));
  let best = S, bh = h(back, side), n = 0;
  while (heap.size && n < budget) {
    const c = heap.pop();
    if (state[c] === 3) continue;
    state[c] = 3; n++;
    const i = c % W, j = (c - i) / W, hc = h(i, j);
    if (hc < bh) { bh = hc; best = c; }
    if (c === T) break;
    for (let e = 0; e < 8; e++) {
      const [di, dj] = DIRS[e], ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const o = nj * W + ni;
      if (state[o] === 3 || !ok(o)) continue;
      if (e >= 4 && (!ok(j * W + ni) || !ok(nj * W + i))) continue;
      const x = X(ni, nj), z = Z(ni, nj);
      const v = g[c] + (e >= 4 ? 1.414 : 1) + (G.cost ? G.cost(x, z) / cell : 0);
      if (v >= g[o]) continue;
      if (G.link && !G.link(X(i, j), Z(i, j), x, z)) continue;
      g[o] = v; prev[o] = c; heap.push(o, v + h(ni, nj) * 1.25);
    }
  }
  const raw: XZ[] = [];
  for (let c = best; c >= 0; c = prev[c]) { const i = c % W, j = (c - i) / W; raw.push(c === T ? [bx, bz] : c === S ? [ax, az] : [X(i, j), Z(i, j)]); }
  raw.reverse();
  return { pts: pull(G, raw, cell * 0.5), whole: best === T };
}

function pull(G: Around, raw: XZ[], step: number): XZ[] {
  if (raw.length < 3) return raw;
  const clean = (a: XZ, b: XZ) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / step));
    for (let k = 1; k < n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n; if (!G.open(x, z) || (G.cost?.(x, z) ?? 0) > 0) return false; }
    return !G.link || G.link(a[0], a[1], b[0], b[1]);
  };
  const out: XZ[] = [raw[0]];
  for (let i = 0; i < raw.length - 1;) {
    let j = Math.min(raw.length - 1, i + 24);
    while (j > i + 1 && !clean(raw[i], raw[j])) j = i + Math.max(1, Math.floor((j - i) * 0.6));
    out.push(raw[j]); i = j;
  }
  return out;
}

export function splice(pts: XZ[], path: Path, s: number): Path {
  const out = pts.slice();
  for (let i = 0; i < path.pts.length; i++) if (path.cum[i] > s + 0.05) out.push(path.pts[i]);
  return new Path(out);
}

export class Snags {
  private list: { x: number; z: number; until: number }[] = [];
  add(x: number, z: number, now: number) {
    const m = this.list.find((q) => Math.hypot(q.x - x, q.z - z) < 1);
    if (m) { m.until = now + 20; return; }
    this.list.push({ x, z, until: now + 20 });
    if (this.list.length > 24) this.list.shift();
  }
  near(x: number, z: number, r: number, now: number) {
    if (this.list.length && this.list.some((q) => q.until < now)) this.list = this.list.filter((q) => q.until >= now);
    return this.list.filter((q) => Math.abs(q.x - x) < r && Math.abs(q.z - z) < r);
  }
  clear() { this.list.length = 0; }
}
