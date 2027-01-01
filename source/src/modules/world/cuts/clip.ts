import { clipHalf } from '../util.ts';
import type { Cuts } from './plan.ts';
import { inCell, without, type Cell } from './shape.ts';

type Arr = Float32Array | Int8Array | Uint8Array | Uint16Array | Int16Array;
interface Soup { pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; idx: Uint32Array; [k: string]: unknown }

const LYING = 1.6;

const SLACK = 0.01;
const NONE: Cell[] = [];
const closed = new WeakMap<Cell, boolean>();
function bounded(c: Cell) {
  let v = closed.get(c);
  if (v !== undefined) return v;
  const b = c.b, e = SLACK / 2;
  v = c.planes.length > 2 && Number.isFinite(b.minX + b.minZ + b.maxX + b.maxZ);
  if (v) {
    let p = [[b.minX - 1, b.minZ - 1], [b.maxX + 1, b.minZ - 1], [b.maxX + 1, b.maxZ + 1], [b.minX - 1, b.maxZ + 1]];
    for (const [nx, nz, k] of c.planes) { p = clipHalf(p, nx, nz, k); if (p.length < 3) break; }
    v = p.length > 2 && p.every(([x, z]) => x > b.minX - e && x < b.maxX + e && z > b.minZ - e && z < b.maxZ + e);
  }
  closed.set(c, v);
  return v;
}

export class CellIndex {
  readonly cells: Cell[];
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number;
  private size = 1; private w = 0; private h = 0;
  private start = new Int32Array(1); private list = new Int32Array(0);
  private seen = new Int32Array(0); private stamp = 0; private found: number[] = [];
  private one: Cell[][] = [];
  readonly filed: boolean;

  constructor(cells: Cell[]) {
    this.cells = cells;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const { b } of cells) { x0 = Math.min(x0, b.minX); z0 = Math.min(z0, b.minZ); x1 = Math.max(x1, b.maxX); z1 = Math.max(z1, b.maxZ); }
    this.x0 = x0; this.z0 = z0; this.x1 = x1; this.z1 = z1;
    this.filed = cells.length > 12 && cells.every(bounded);
    if (!this.filed) return;
    const W = x1 - x0, H = z1 - z0;
    this.size = Math.max(4, Math.sqrt((W * H) / 16384), Math.max(W, H) / 1024);
    this.w = Math.floor(W / this.size) + 1; this.h = Math.floor(H / this.size) + 1;
    const N = this.w * this.h, start = (this.start = new Int32Array(N + 1));
    for (let pass = 0; pass < 2; pass++) {
      const fill = pass ? start.slice() : start;
      for (let k = 0; k < cells.length; k++) {
        const b = cells[k].b, i1 = this.col(b.maxX + SLACK), j0 = this.row(b.minZ - SLACK), j1 = this.row(b.maxZ + SLACK);
        for (let i = this.col(b.minX - SLACK); i <= i1; i++) for (let j = j0; j <= j1; j++) { if (pass) this.list[fill[i * this.h + j]++] = k; else start[i * this.h + j + 1]++; }
      }
      if (!pass) { for (let k = 0; k < N; k++) start[k + 1] += start[k]; this.list = new Int32Array(start[N]); }
    }
    this.seen = new Int32Array(cells.length);
  }
  private col(x: number) { return Math.max(0, Math.min(this.w - 1, Math.floor((x - this.x0) / this.size))); }
  private row(z: number) { return Math.max(0, Math.min(this.h - 1, Math.floor((z - this.z0) / this.size))); }

  touches(x0: number, z0: number, x1: number, z1: number) {
    if (x0 > this.x1 || x1 < this.x0 || z0 > this.z1 || z1 < this.z0) return false;
    if (!this.filed || !(x0 <= x1 && z0 <= z1)) return true;
    const S = this.start, i1 = this.col(x1), j0 = this.row(z0), j1 = this.row(z1);
    for (let i = this.col(x0); i <= i1; i++) if (S[i * this.h + j1 + 1] > S[i * this.h + j0]) return true;
    return false;
  }
  near(x0: number, z0: number, x1: number, z1: number): Cell[] {
    if (!this.filed || !(x0 <= x1 && z0 <= z1)) return this.cells;
    const S = this.start, L = this.list, i0 = this.col(x0), i1 = this.col(x1), j0 = this.row(z0), j1 = this.row(z1);
    if (i0 === i1) {
      const a = S[i0 * this.h + j0], e = S[i0 * this.h + j1 + 1];
      if (a === e) return NONE;
      if (j0 === j1) { const k = i0 * this.h + j0; let l = this.one[k]; if (!l) { l = this.one[k] = []; for (let n = a; n < e; n++) l.push(this.cells[L[n]]); } return l; }
    }
    const f = this.found, stamp = ++this.stamp;
    f.length = 0;
    for (let i = i0; i <= i1; i++) for (let n = S[i * this.h + j0], e = S[i * this.h + j1 + 1]; n < e; n++) {
      const k = L[n];
      if (this.seen[k] === stamp) continue;
      this.seen[k] = stamp;
      const b = this.cells[k].b;
      if (b.minX - SLACK > x1 || b.maxX + SLACK < x0 || b.minZ - SLACK > z1 || b.maxZ + SLACK < z0) continue;
      f.push(k);
    }
    if (!f.length) return NONE;
    if (f.length > 1) f.sort((a, b) => a - b);
    const out = new Array<Cell>(f.length);
    for (let n = 0; n < f.length; n++) out[n] = this.cells[f[n]];
    return out;
  }
}

export function clipMesh<T extends { pos: Float32Array; idx: Uint32Array }>(mesh: T | null | undefined, cells: Cell[], grade: (x: number, z: number) => number, runs?: number[], pairs?: Float32Array, index?: CellIndex): T | null | undefined {
  if (!mesh || !cells.length) return mesh;
  const m = mesh as unknown as Soup, P = m.pos, I = m.idx, n = P.length / 3;
  const all = cells, X = index ?? (cells.length > 12 && I.length > 300 ? new CellIndex(cells) : undefined);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  if (X) ({ x0, z0, x1, z1 } = X);
  else for (const { b } of cells) { x0 = Math.min(x0, b.minX); z0 = Math.min(z0, b.minZ); x1 = Math.max(x1, b.maxX); z1 = Math.max(z1, b.maxZ); }
  let keys: string[] | undefined, stride: number[] = [], src: Arr[] = [], add: number[][] = [], coded: boolean[] = [], mixed = false;
  const out: number[] = [];
  let remap: Int32Array | undefined;
  const vertex = (i: number) => { const v = [P[i * 3], P[i * 3 + 2], P[i * 3 + 1], i]; for (let k = 1; k < keys!.length; k++) for (let c = 0; c < stride[k]; c++) v.push(src[k][i * stride[k] + c]); return v; };
  const emit = (v: number[]) => {
    add[0].push(v[0], v[2], v[1]);
    let o = 4;
    for (let k = 1; k < keys!.length; k++) for (let c = 0; c < stride[k]; c++, o += 1) add[k].push((coded[k] && (mixed || c === 3)) || keys![k] === 'aux' || keys![k] === 'cell' ? src[k][Math.round(v[3]) * stride[k] + c] : src[k] instanceof Float32Array ? v[o] : Math.round(v[o]));
    return n + add[0].length / 3 - 1;
  };
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[c], cz = P[c + 2];
    if (remap) remap[i / 3] = out.length;
    const tx0 = Math.min(ax, bx, cx), tx1 = Math.max(ax, bx, cx), tz0 = Math.min(az, bz, cz), tz1 = Math.max(az, bz, cz);
    if (tx0 > x1 || tx1 < x0 || tz0 > z1 || tz1 < z0) { out.push(I[i], I[i + 1], I[i + 2]); continue; }
    const cells = X ? X.near(tx0, tz0, tx1, tz1) : all;
    if (!cells.length) { out.push(I[i], I[i + 1], I[i + 2]); continue; }
    if (!keys) {
      keys = ['pos', ...Object.keys(m).filter((k) => k !== 'pos' && k !== 'idx' && k !== 'tiles' && ArrayBuffer.isView(m[k]))];
      src = keys.map((k) => m[k] as Arr); stride = src.map((s) => s.length / n); add = keys.map(() => []); coded = keys.map((k, j) => k === 'col' && stride[j] === 4);
      remap = new Int32Array(I.length / 3 + 1); for (let k = 0; k <= i / 3; k++) remap[k] = k * 3;
    }
    const mx = (ax + bx + cx) / 3, mz = (az + bz + cz) / 3, my = (P[a + 1] + P[b + 1] + P[c + 1]) / 3;
    const hi = Math.max(P[a + 1], P[b + 1], P[c + 1]), lo = Math.min(P[a + 1], P[b + 1], P[c + 1]), top = grade(mx, mz) + LYING;
    if (lo > top || (my > top && hi - lo > 2)) { out.push(I[i], I[i + 1], I[i + 2]); continue; }
    mixed = !!m.col && (m.col[I[i] * 4 + 3] !== m.col[I[i + 1] * 4 + 3] || m.col[I[i] * 4 + 3] !== m.col[I[i + 2] * 4 + 3]);
    const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    const ext = Math.abs(cross) > 1e-4 ? Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz)) : 0;
    if (Math.abs(cross) > 1e-4 && Math.abs(cross) > 0.08 * ext * ext * 0.5) {
      const tri = [vertex(I[i]), vertex(I[i + 1]), vertex(I[i + 2])], parts = without(cells, tri);
      if (parts.length === 1 && parts[0] === tri) { out.push(I[i], I[i + 1], I[i + 2]); continue; }
      for (const p of parts) { const q = p.map(emit); for (let k = 1; k + 1 < q.length; k++) out.push(q[0], q[k], q[k + 1]); }
      continue;
    }
    const ab = Math.hypot(bx - ax, bz - az), ac = Math.hypot(cx - ax, cz - az), bc = Math.hypot(cx - bx, cz - bz);
    let ux = ax, uz = az, wx = bx, wz = bz, best = ab;
    if (ac > best) { best = ac; wx = cx; wz = cz; }
    if (bc > best) { best = bc; ux = bx; uz = bz; wx = cx; wz = cz; }
    if (best < 1e-3) { let inn = false; for (let n = 0; n < cells.length && !inn; n++) inn = inCell(cells[n], mx, mz); if (!inn) out.push(I[i], I[i + 1], I[i + 2]); continue; }
    const dx = (wx - ux) / best, dz = (wz - uz) / best, s0 = dx * ux + dz * uz;
    let keep: [number, number][] | undefined;
    for (let n = 0; n < cells.length; n++) {
      let t0 = 0, t1 = best;
      const pl = cells[n].planes;
      for (let e = 0; e < pl.length; e++) {
        const nx = pl[e][0], nz = pl[e][1], d = nx * ux + nz * uz - pl[e][2], r = nx * dx + nz * dz;
        if (Math.abs(r) < 1e-9) { if (d < 0) { t1 = -1; break; } } else if (r > 0) t0 = Math.max(t0, -d / r); else t1 = Math.min(t1, -d / r);
        if (t1 <= t0) break;
      }
      if (t1 > t0) keep = (keep ?? [[0, best]]).flatMap(([p, e]): [number, number][] => ([[p, Math.min(e, t0)], [Math.max(p, t1), e]] as [number, number][]).filter(([f, g]) => g - f > 1e-3));
    }
    if (!keep) { out.push(I[i], I[i + 1], I[i + 2]); continue; }
    if (keep.length === 1 && keep[0][0] === 0 && keep[0][1] === best) { out.push(I[i], I[i + 1], I[i + 2]); continue; }
    const tri = [vertex(I[i]), vertex(I[i + 1]), vertex(I[i + 2])];
    for (const [f, g] of keep) {
      let p = f > 0 ? clipHalf(tri, dx, dz, s0 + f) : tri;
      if (g < best) p = clipHalf(p, -dx, -dz, -(s0 + g));
      const q = p.map(emit);
      for (let k = 1; k + 1 < q.length; k++) out.push(q[0], q[k], q[k + 1]);
    }
  }
  if (!keys || (out.length === I.length && !add[0].length)) return mesh;
  remap![I.length / 3] = out.length;
  const at = (i: number) => remap![Math.min(I.length, i) / 3 | 0];
  keys.forEach((k, j) => {
    const s = src[j], C = s.constructor as new (n: number) => Arr, d = new C(s.length + add[j].length);
    d.set(s); d.set(add[j], s.length); m[k] = d;
  });
  m.idx = new Uint32Array(out);
  if (runs) for (let k = 0; k < runs.length; k++) runs[k] = at(runs[k]);
  if (pairs) for (let k = 0; k + 3 < pairs.length; k += 8) for (const o of [0, 2]) { const s = at(pairs[k + o]), e = at(pairs[k + o] + pairs[k + o + 1]); pairs[k + o] = s; pairs[k + o + 1] = e - s; }
  return mesh;
}

const REACH = 60;
export function clipFor(C: Cuts, x: number, z: number, size: number, grade: (x: number, z: number) => number, skip?: ReadonlySet<Cell>) {
  let cells = C.list.length ? C.openings(x - REACH, z - REACH, x + size + REACH, z + size + REACH) : [];
  if (skip) cells = cells.filter((c) => !skip.has(c));
  if (!cells.length) return undefined;
  return <T extends { pos: Float32Array; idx: Uint32Array; tiles?: Float32Array }>(m: T | null | undefined, runs?: number[]): T | null => {
    if (!m) return null;
    clipMesh(m, cells, grade, runs, m.tiles);
    return m.idx.length ? m : null;
  };
}
