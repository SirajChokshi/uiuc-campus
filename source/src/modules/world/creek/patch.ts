import type { Bounds } from '../../../core/data.ts';
import { triangulate } from '../areas.ts';
import { cellOf, convex, inCell, inside, ringX, type Cell } from '../cuts/shape.ts';
import type { Sink } from '../infra/types.ts';
import type { Mesh } from '../mesh.ts';
import { LAYERS } from '../surfaces.ts';
import { Grid, area, bbox, clamp, edgeDist, lerp, smooth } from '../util.ts';
import { LOOK } from './course.ts';
import { paint, quad, surface } from './lining.ts';
import type { Finish, XZ } from './types.ts';

export interface Reshape {
  ring: XZ[];
  y?: number | ((x: number, z: number) => number);
  pos?: number[]; idx?: number[];
  cell?: number;
  ease?: number;
  finish?: Finish | ((x: number, z: number) => Finish) | null;
  edge?: Finish | null;
  collide?: boolean;
  cutPaths?: boolean;
  trees?: boolean;
  fill?: Finish | null;
  key?: string;
}

const SLIVER = 0.5;

export const REACH = 40;

const turn = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
export function piecesOf(r: XZ[]): XZ[][] {
  const ring = ringX(r);
  if (convex(ring)) return [ring];
  const { pts, idx } = triangulate([ring]);
  const list: (number[] | null)[] = [], N = pts.length, owner = new Map<number, number>();
  const file = (i: number) => { const p = list[i]!; for (let a = 0; a < p.length; a++) owner.set(p[a] * N + p[(a + 1) % p.length], i); };
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]], a = area([pts[t[0]], pts[t[1]], pts[t[2]]]);
    if (Math.abs(a) > 1e-6) { list.push(a < 0 ? t.reverse() : t); file(list.length - 1); }
  }
  const ok = (p: number[]) => { for (let i = 0, n = p.length; i < n; i++) if (turn(pts[p[i]], pts[p[(i + 1) % n]], pts[p[(i + 2) % n]]) < -1e-7) return false; return true; };
  const join = (i: number, j: number) => {
    const P = list[i]!, Q = list[j]!;
    for (let a = 0; a < P.length; a++) {
      const u = P[a], v = P[(a + 1) % P.length], k = Q.indexOf(v);
      if (k < 0 || Q[(k + 1) % Q.length] !== u) continue;
      const M: number[] = [];
      for (let m = 1; m <= P.length; m++) M.push(P[(a + m) % P.length]);
      for (let m = 2; m < Q.length; m++) M.push(Q[(k + m) % Q.length]);
      if (!ok(M)) continue;
      list[i] = M; list[j] = null; file(i);
      return true;
    }
    return false;
  };
  for (let i = 0; i < list.length;) {
    const P = list[i];
    let done = false;
    if (P) {
      const next: number[] = [];
      for (let a = 0; a < P.length; a++) { const j = owner.get(P[(a + 1) % P.length] * N + P[a]); if (j !== undefined && j > i && list[j]) next.push(j); }
      if (next.length > 1) next.sort((u, v) => u - v);
      for (const j of next) if (join(i, j)) { done = true; break; }
    }
    if (!done) { i++; continue; }
    const M = list[i]!;
    for (let a = 0; a < M.length; a++) { const j = owner.get(M[(a + 1) % M.length] * N + M[a]); if (j !== undefined && j < i && list[j]) i = j; }
  }
  return list.filter((p): p is number[] => !!p).map((p) => p.map((i) => pts[i])).map((q) => q.filter((v, i) => Math.abs(turn(q[(i + q.length - 1) % q.length], v, q[(i + 1) % q.length])) > 1e-7));
}

export class Patch {
  ring: XZ[]; b: Bounds; cells: Cell[];
  pos: number[] = []; idx: number[] = [];
  spec: Reshape;
  rank = 0;
  private near = new Grid<Cell>(4);
  private lo = Infinity;
  private gx = 0; private gz = 0; private gw = 0; private gh = 0; private start = new Int32Array(1); private tris = new Int32Array(0);
  private level = NaN;

  constructor(spec: Reshape, old: (x: number, z: number) => number) {
    this.spec = spec;
    if (!spec.ring || spec.ring.length < 3 || !spec.ring.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) throw new Error('reshape needs an outline');
    this.ring = ringX(spec.ring); this.b = bbox(this.ring);
    if (Math.abs(area(this.ring)) < 0.05) throw new Error('reshape outline is empty');
    const parts = piecesOf(this.ring).filter((r) => r.length > 2).map((r) => cellOf(r, 0));
    const own = !!(spec.pos && spec.idx);
    if (own) { this.pos = spec.pos!.slice(); this.idx = spec.idx!.slice(); }
    else this.sample(parts, old);
    if (!this.idx.length || !this.pos.every(Number.isFinite) || !this.idx.every((i) => i >= 0 && i * 3 < this.pos.length)) throw new Error('reshape has a bad surface');
    const P = this.pos;
    for (let i = 1; i < P.length; i += 3) if (P[i] < this.lo) this.lo = P[i];
    for (const c of parts) { c.y0 = c.y1 = this.lo - 1; this.near.addB(c, c.b); }
    this.cells = parts;
    if (!own && typeof spec.y === 'number' && !spec.ease) { this.level = spec.y; return; }
    this.file();
  }

  private file() {
    const P = this.pos, I = this.idx;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i + 2 < P.length; i += 3) { if (P[i] < x0) x0 = P[i]; if (P[i] > x1) x1 = P[i]; if (P[i + 2] < z0) z0 = P[i + 2]; if (P[i + 2] > z1) z1 = P[i + 2]; }
    const gx = (this.gx = Math.floor(x0 / 2)), gz = (this.gz = Math.floor(z0 / 2)), W = (this.gw = Math.floor(x1 / 2) - gx + 1), H = (this.gh = Math.floor(z1 / 2) - gz + 1);
    if (W * H > 1e6) throw new Error('reshape has a bad surface');
    const start = (this.start = new Int32Array(W * H + 1));
    for (let pass = 0; pass < 2; pass++) {
      const fill = pass ? start.slice() : start;
      for (let i = 0; i + 2 < I.length; i += 3) {
        const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
        const i0 = Math.floor(Math.min(P[a], P[b], P[c]) / 2) - gx, i1 = Math.floor(Math.max(P[a], P[b], P[c]) / 2) - gx;
        const j0 = Math.floor(Math.min(P[a + 2], P[b + 2], P[c + 2]) / 2) - gz, j1 = Math.floor(Math.max(P[a + 2], P[b + 2], P[c + 2]) / 2) - gz;
        for (let u = i0; u <= i1; u++) for (let v = j0; v <= j1; v++) { if (pass) this.tris[fill[u * H + v]++] = i; else start[u * H + v + 1]++; }
      }
      if (!pass) { for (let k = 0; k < W * H; k++) start[k + 1] += start[k]; this.tris = new Int32Array(start[W * H]); }
    }
  }

  private sample(parts: Cell[], old: (x: number, z: number) => number) {
    const { y, ease = 0 } = this.spec, f = typeof y === 'function' ? y : () => y ?? NaN;
    if (y === undefined) throw new Error('reshape needs `y` or `pos` and `idx`');
    const rings = [this.ring], H = (x: number, z: number) => (ease > 0 ? lerp(old(x, z), f(x, z), smooth(0, ease, edgeDist(rings, x, z))) : f(x, z));
    const seen = new Map<number, number>(), pos = this.pos, idx = this.idx;
    const vert = (x: number, z: number) => {
      const k = (Math.round(x * 500) + 4194304) * 8388608 + Math.round(z * 500) + 4194304;
      let i = seen.get(k);
      if (i === undefined) { i = pos.length / 3; pos.push(x, H(x, z), z); seen.set(k, i); }
      return i;
    };
    const tri = (a: number, b: number, c: number) => { if (a !== b && b !== c && a !== c) idx.push(a, b, c); };
    const fan = (r: number[][]) => { const a = vert(r[0][0], r[0][1]); let b = vert(r[1][0], r[1][1]); for (let i = 2; i < r.length; i++) { const c = vert(r[i][0], r[i][1]); tri(a, b, c); b = c; } };
    if (typeof y === 'number' && !ease) { for (const c of parts) fan(c.ring); return; }
    const b = this.b, g = Math.max(clamp(this.spec.cell ?? 1, 0.25, 8), Math.sqrt(((b.maxX - b.minX) * (b.maxZ - b.minZ)) / 6000));
    for (const c of parts) for (let i = Math.floor(c.b.minX / g); i * g < c.b.maxX; i++) for (let j = Math.floor(c.b.minZ / g); j * g < c.b.maxZ; j++) {
      const x0 = i * g, z0 = j * g, x1 = x0 + g, z1 = z0 + g;
      let whole = true, out = false;
      for (const [nx, nz, k] of c.planes) {
        const d = nx * (nx > 0 ? x0 : x1) + nz * (nz > 0 ? z0 : z1) - k;
        if (d >= 0) continue;
        whole = false;
        if (nx * (nx > 0 ? x1 : x0) + nz * (nz > 0 ? z1 : z0) - k < 0) { out = true; break; }
      }
      if (out) continue;
      if (whole) { const a = vert(x0, z0), p = vert(x1, z0), q = vert(x1, z1); tri(a, p, q); tri(a, q, vert(x0, z1)); continue; }
      for (const t of [[[x0, z0], [x1, z0], [x1, z1]], [[x0, z0], [x1, z1], [x0, z1]]]) { const q = inside(c.planes, t); if (q.length > 2) fan(q); }
    }
  }

  has(x: number, z: number) {
    const b = this.b;
    if (x < b.minX - 1e-5 || x > b.maxX + 1e-5 || z < b.minZ - 1e-5 || z > b.maxZ + 1e-5) return false;
    const l = this.near.at(x, z); for (let i = 0; i < l.length; i++) if (inCell(l[i], x, z)) return true; return false;
  }

  at(x: number, z: number) {
    if (!this.has(x, z)) return NaN;
    if (this.level === this.level) return this.level;
    const best = this.on(x, z);
    if (best > -Infinity) return best;
    return typeof this.spec.y === 'number' ? this.spec.y : typeof this.spec.y === 'function' ? this.spec.y(x, z) : this.nearest(x, z, SLIVER)?.[1] ?? this.lo;
  }

  private nearest(x: number, z: number, r: number): number[] | undefined {
    const P = this.pos, I = this.idx, H = this.gh;
    let bd = r, out: number[] | undefined;
    const u1 = Math.min(this.gw - 1, Math.floor((x + r) / 2) - this.gx), v1 = Math.min(H - 1, Math.floor((z + r) / 2) - this.gz);
    for (let u = Math.max(0, Math.floor((x - r) / 2) - this.gx); u <= u1; u++) for (let v = Math.max(0, Math.floor((z - r) / 2) - this.gz); v <= v1; v++) for (let n = this.start[u * H + v]; n < this.start[u * H + v + 1]; n++) {
      const i = this.tris[n], a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      if (Math.abs((P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c] - P[a])) < 1e-6) continue;
      for (let e = 0; e < 3; e++) {
        const p = I[i + e] * 3, q = I[i + ((e + 1) % 3)] * 3, ex = P[q] - P[p], ez = P[q + 2] - P[p + 2];
        const t = clamp(((x - P[p]) * ex + (z - P[p + 2]) * ez) / (ex * ex + ez * ez || 1), 0, 1), px = P[p] + ex * t, pz = P[p + 2] + ez * t, d = Math.hypot(x - px, z - pz), y = lerp(P[p + 1], P[q + 1], t);
        if (d < bd - 1e-4 || (out && d < bd + 1e-4 && y > out[1])) { bd = Math.min(bd, d); out = [px, y, pz]; }
      }
    }
    return out;
  }

  private filled?: { pos: number[]; idx: number[] };
  get fill() {
    if (this.filled) return this.filled;
    const pos: number[] = [], idx: number[] = [], r = this.ring;
    this.filled = { pos, idx };
    if (!this.spec.pos || !this.spec.idx || this.spec.fill === null) return this.filled;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.02) continue;
      const n = Math.ceil(l / 0.5), ox = (b[1] - a[1]) / l, oz = -(b[0] - a[0]) / l;
      const S = (k: number): XZ => { const t = clamp(k / n, 0.01 / l, 1 - 0.01 / l); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; };
      const gap: boolean[] = [];
      for (let k = 0; k <= n; k++) { const [sx, sz] = S(k); const px = sx - ox * 0.015, pz = sz - oz * 0.015; gap.push(this.has(px, pz) && this.on(px, pz) === -Infinity); }
      if (!gap.some((g, k) => g && k > 0 && k < n) && n > 1) continue;
      let prev = -1;
      for (let k = 0; k <= n; k++) {
        const q = gap[k] || gap[k - 1] || gap[k + 1] ? this.nearest(...S(k), SLIVER) : undefined;
        if (!q) { prev = -1; continue; }
        const v = pos.length / 3;
        pos.push(lerp(a[0], b[0], k / n), q[1], lerp(a[1], b[1], k / n), q[0] - ox * 0.03, q[1], q[2] - oz * 0.03);
        if (prev >= 0 && (gap[k] || gap[k - 1])) idx.push(prev, v, v + 1, prev, v + 1, prev + 1);
        prev = v;
      }
    }
    return this.filled;
  }
  get whole() {
    const f = this.fill;
    if (!f.idx.length) return { pos: this.pos, idx: this.idx };
    const n = this.pos.length / 3;
    return { pos: this.pos.concat(f.pos), idx: this.idx.concat(f.idx.map((i) => i + n)) };
  }

  private on(x: number, z: number) {
    const P = this.pos, I = this.idx, u0 = Math.floor(x / 2) - this.gx, v0 = Math.floor(z / 2) - this.gz;
    let best = -Infinity;
    if (u0 >= 0 && v0 >= 0 && u0 < this.gw && v0 < this.gh) for (let n = this.start[u0 * this.gh + v0], end = this.start[u0 * this.gh + v0 + 1]; n < end; n++) {
      const i = this.tris[n], a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const den = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]);
      if (Math.abs(den) < 1e-10) continue;
      const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / den, v = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / den, w = 1 - u - v;
      if (u >= -1e-4 && v >= -1e-4 && w >= -1e-4) best = Math.max(best, u * P[a + 1] + v * P[b + 1] + w * P[c + 1]);
    }
    return best;
  }

  finishAt(x: number, z: number): Finish { const f = this.spec.finish; return typeof f === 'function' ? f(x, z) : f ?? LOOK.natural.face; }

  draw(o: Sink) {
    if (this.spec.finish === null) {
      const { pos: P, idx: I } = this.fill, key = this.spec.key ?? 'concrete';
      if (!I.length || (key === 'water' && !this.spec.fill)) return;
      const f = this.spec.fill ?? { layer: 'earth', ground: LAYERS.find((l) => l.key === key)?.id ?? 'concrete' };
      for (let i = 0; i < I.length; i += 6) {
        const q = [I[i], I[i + 1], I[i + 2], I[i + 5]].map((v) => [P[v * 3], P[v * 3 + 1] - 0.01, P[v * 3 + 2]]);
        quad(surface(o, f, q[0][0], q[0][2]), q, [0, 1, 0], q.map((p) => [p[0], p[2]]));
      }
      return;
    }
    const { pos: P, idx: I } = this.whole, N = new Float64Array(P.length);
    const face = (i: number) => {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      return n[1] < 0 ? { n: n.map((v) => -v), flip: true } : { n, flip: false };
    };
    for (let i = 0; i < I.length; i += 3) { const { n } = face(i); for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) N[I[i + k] * 3 + e] += n[e]; }
    const made = new Map<Mesh, Map<number, number>>();
    for (let i = 0; i < I.length; i += 3) {
      const { n, flip } = face(i), l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-9) continue;
      const t = [I[i], I[flip ? i + 2 : i + 1], I[flip ? i + 1 : i + 2]].map((v) => v * 3);
      const cx = (P[t[0]] + P[t[1]] + P[t[2]]) / 3, cz = (P[t[0] + 2] + P[t[1] + 2] + P[t[2] + 2]) / 3, f = this.finishAt(cx, cz);
      const steep = n[1] / l < 0.6, m = surface(o, f, cx, cz, 1, steep);
      let ids = made.get(m);
      if (!ids) made.set(m, (ids = new Map()));
      for (const v of t) {
        const nl = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1, sn = [N[v] / nl, N[v + 1] / nl, N[v + 2] / nl];
        const crease = steep || (sn[0] * n[0] + sn[1] * n[1] + sn[2] * n[2]) / l < 0.8, q = crease ? n.map((e) => e / l) : sn;
        const key = v * 256 + m.layer * 8 + m.bias, had = crease ? undefined : ids.get(key);
        if (had !== undefined) { m.idx.push(had); continue; }
        const id = steep ? m.v(P[v], P[v + 1], P[v + 2], q[0], q[1], q[2], P[v] * (n[2] / l) - P[v + 2] * (n[0] / l), P[v + 1]) : m.v(P[v], P[v + 1], P[v + 2], q[0], q[1], q[2], P[v], P[v + 2]);
        if (!crease) ids.set(key, id);
        m.idx.push(id);
      }
    }
  }

  skirts(outside: (x: number, z: number) => number, skip: (x: number, z: number) => boolean = () => false): number[][][] {
    const out: number[][][] = [], r = this.ring;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.02) continue;
      const n = Math.ceil(l / 0.5), ox = (b[1] - a[1]) / l, oz = -(b[0] - a[0]) / l;
      const at = (k: number) => {
        const t = clamp(k / n, 0.02 / l, 1 - 0.02 / l), x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t);
        return { x: lerp(a[0], b[0], k / n), z: lerp(a[1], b[1], k / n), i: this.at(x - ox * 0.03, z - oz * 0.03), o: outside(x + ox * 0.08, z + oz * 0.08) };
      };
      let p = at(0);
      for (let k = 1; k <= n; k++) {
        const q = at(k), mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
        if (!skip(mx + ox * 0.08, mz + oz * 0.08) && !skip(mx - ox * 0.03, mz - oz * 0.03) && Number.isFinite(p.i + q.i) && Math.max(Math.abs(p.i - p.o), Math.abs(q.i - q.o)) > 0.03) {
          const s = p.i + q.i > p.o + q.o ? 1 : -1;
          out.push([[p.x, Math.min(p.i, p.o) - 0.15, p.z], [q.x, Math.min(q.i, q.o) - 0.15, q.z], [q.x, Math.max(q.i, q.o), q.z], [p.x, Math.max(p.i, p.o), p.z], [ox * s, 0, oz * s]]);
        }
        p = q;
      }
    }
    return out;
  }
}

export function drawSkirts(o: Sink, list: number[][][], f: Finish) {
  if (!list.length) return;
  const k = f.ground !== undefined ? surface(o, f, list[0][0][0], list[0][0][2]) : paint(o.mid, f);
  for (const [a, b, c, d, n] of list) quad(k, [a, b, c, d], n, [a, b, c, d].map((p) => [p[0] * n[2] - p[2] * n[0], p[1]]));
}
