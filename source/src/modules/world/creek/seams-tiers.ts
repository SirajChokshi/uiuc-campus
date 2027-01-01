


import type { Bounds } from '../../../core/data.ts';
import type { Quality } from '../../../core/types.ts';
import type { Out } from '../build-roads.ts';
import { overlap, type Cell } from '../cuts/shape.ts';
import { COVER, FRINGE, MIX_SPAN } from '../infra/earthworks/shared.ts';
import { Kit } from '../infra/kit.ts';
import type { InfraPlan } from '../infra/plan.ts';
import type { Draw, Job, Sink } from '../infra/types.ts';
import { Mesh, type MeshData } from '../mesh.ts';
import type { Terrain } from '../terrain.ts';
import type { Creek } from './build.ts';
import type { Field } from './field.ts';
import { Cover, PART, joinsOf } from './seams-tiers-join.ts';
import { thinSheet } from './seams-tiers-thin.ts';

const STEP = 0.25;
const STRAY = 0.35;
const STRAYED = 1, OPEN = 0.125;
const SHEET = 4;
const LOOSE = 1;
const UNDER = 0.04;

const G = 0, FLAT = 1, COV = 2, FRI = 3, BIG = 4, MID = 5, SOL = 6;
const NAMES = ['g', 'flat', COVER, FRINGE, 'big', 'mid', 's'];

type Drawn = (MeshData | null)[] & { other?: [string, MeshData][]; failed?: boolean };

function draw(t: Terrain, quality: Quality, d: Draw, lod: number, world: Out): Drawn {
  const kit = () => new Kit(t).paint('concrete'), spare = kit(), m: Mesh[] = [new Mesh(t), kit(), kit(), kit(), kit(), kit(), new Mesh(t)], other = new Map<string, Kit>();
  const o: Sink = {
    lod, quality, big: m[BIG] as Kit, mid: m[MID] as Kit, flat: m[FLAT] as Kit, world: { ...world, g: m[G], s: m[SOL], lod, cast: undefined, kerbs: undefined }, near: false,
    fine: () => spare, put() {},
    own(name) {
      if (name === COVER) return m[COV] as Kit;
      if (name === FRINGE) return m[FRI] as Kit;
      if (!lod) return spare;
      let k = other.get(name); if (!k) other.set(name, (k = kit()));
      return k;
    },
  };
  try { d(o); } catch { const none: Drawn = NAMES.map(() => null); none.failed = true; return none; }
  const out: Drawn = m.map((q) => q.data());
  for (const [name, k] of other) { const q = k.data(); if (q) (out.other ??= []).push([name, q]); }
  return out;
}

class Faces {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = [];
  idx: number[] = []; kind: number[] = []; job: number[] = [];
  area: number[] = [];
  ground: number[] = [];
  from: number[] = []; to: number[] = [];
  get n() { return this.kind.length; }
  add(job: number, d: Drawn) {
    this.from[job] = this.n;
    d.forEach((m, kind) => {
      if (!m) return;
      const base = this.pos.length / 3;
      for (let i = 0; i < m.pos.length; i++) { this.pos.push(m.pos[i]); this.nor.push(m.nor[i]); }
      for (let i = 0; i < m.uv.length; i++) this.uv.push(m.uv[i]);
      for (let i = 0; i < m.col.length; i++) this.col.push(m.col[i]);
      for (let i = 0; i + 2 < m.idx.length; i += 3) {
        const a = m.idx[i] * 3, b = m.idx[i + 1] * 3, c = m.idx[i + 2] * 3, P = m.pos;
        this.idx.push(base + m.idx[i], base + m.idx[i + 1], base + m.idx[i + 2]);
        this.kind.push(kind); this.job.push(job);
        this.area.push(-((P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c] - P[a])));
        this.ground.push(kind === G || kind === COV || kind === FRI ? 1 : 0);
      }
    });
    this.to[job] = this.n;
    this.sheets(this.from[job], this.n);
  }
  private sheets(f0: number, f1: number) {
    const P = this.pos, I = this.idx, id = new Map<number, number>(), up: number[] = [], list: number[] = [];
    const root = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    const of = (v: number) => {
      const k = (Math.round(P[v * 3] * 50) + 262144) * 17179869184 + (Math.round(P[v * 3 + 2] * 50) + 262144) * 32768 + ((Math.round(P[v * 3 + 1] * 50) + 16384) & 32767);
      let i = id.get(k); if (i === undefined) { i = up.length; up.push(i); id.set(k, i); } return i;
    };
    const first: number[] = [];
    for (let f = f0; f < f1; f++) {
      if (this.kind[f] !== FLAT || this.area[f] < 1e-6) continue;
      const a = root(of(I[f * 3]));
      for (const e of [1, 2]) { const b = root(of(I[f * 3 + e])); if (b !== a) up[b] = a; }
      list.push(f); first.push(a);
    }
    const sum = new Map<number, number>();
    list.forEach((f, i) => { const r = root(first[i]); sum.set(r, (sum.get(r) ?? 0) + this.area[f] / 2); });
    list.forEach((f, i) => { if (sum.get(root(first[i]))! >= SHEET) this.ground[f] = 1; });
  }
  mat(f: number) {
    const k = this.kind[f], v = this.idx[f * 3];
    return k * 64 + (k === COV || k === FRI ? Math.floor(this.uv[v * 2 + 1] / MIX_SPAN) : k === G ? this.col[v * 4 + 3] : this.col[v * 4 + 3] >> 3);
  }
}

class Raster {
  x0: number; z0: number; w: number; h: number; s: number;
  cut: Uint8Array;
  constructor(b: Bounds, cells: Cell[]) {
    this.s = Math.max(STEP, Math.sqrt(((b.maxX - b.minX) * (b.maxZ - b.minZ)) / 1.5e6));
    const s = this.s;
    this.x0 = Math.floor(b.minX / s) * s - s; this.z0 = Math.floor(b.minZ / s) * s - s;
    this.w = Math.ceil((b.maxX - this.x0) / s) + 2; this.h = Math.ceil((b.maxZ - this.z0) / s) + 2;
    this.cut = new Uint8Array(this.w * this.h);
    for (const c of cells) {
      const i0 = Math.max(0, Math.floor((c.b.minX - this.x0) / s)), i1 = Math.min(this.w - 1, Math.ceil((c.b.maxX - this.x0) / s));
      const j0 = Math.max(0, Math.floor((c.b.minZ - this.z0) / s)), j1 = Math.min(this.h - 1, Math.ceil((c.b.maxZ - this.z0) / s));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * this.w + i;
        if (this.cut[k]) continue;
        const x = this.x(k), z = this.z(k);
        let inside = true;
        for (const p of c.planes) if (p[0] * x + p[1] * z < p[2]) { inside = false; break; }
        if (inside) this.cut[k] = 1;
      }
    }
  }
  x(k: number) { return this.x0 + ((k % this.w) + 0.5) * this.s; }
  z(k: number) { return this.z0 + (Math.floor(k / this.w) + 0.5) * this.s; }
  each(P: ArrayLike<number>, a: number, b: number, c: number, f: (k: number, y: number) => void) {
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3] - ax, by = P[b * 3 + 1] - ay, bz = P[b * 3 + 2] - az, cx = P[c * 3] - ax, cy = P[c * 3 + 1] - ay, cz = P[c * 3 + 2] - az;
    const cr = bx * cz - bz * cx;
    if (cr > -1e-7) return;
    const s = this.s;
    const i0 = Math.max(0, Math.ceil((ax + Math.min(0, bx, cx) - this.x0) / s - 0.5)), i1 = Math.min(this.w - 1, Math.floor((ax + Math.max(0, bx, cx) - this.x0) / s - 0.5));
    const j0 = Math.max(0, Math.ceil((az + Math.min(0, bz, cz) - this.z0) / s - 0.5)), j1 = Math.min(this.h - 1, Math.floor((az + Math.max(0, bz, cz) - this.z0) / s - 0.5));
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * s - az;
      for (let i = i0; i <= i1; i++) {
        const k = j * this.w + i;
        if (!this.cut[k]) continue;
        const x = this.x0 + (i + 0.5) * s - ax, u = (x * cz - z * cx) / cr, v = (bx * z - bz * x) / cr;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        f(k, ay + by * u + cy * v);
      }
    }
  }
}

class Layer {
  low: Float32Array; lowF: Int32Array; any: Float32Array; anyF: Int32Array; top: Float32Array;
  R: Raster;
  constructor(R: Raster) {
    this.R = R;
    const n = R.w * R.h;
    this.top = new Float32Array(n).fill(-Infinity);
    this.low = new Float32Array(n).fill(Infinity); this.lowF = new Int32Array(n).fill(-1);
    this.any = new Float32Array(n).fill(Infinity); this.anyF = new Int32Array(n).fill(-1);
  }
  face(F: Faces, f: number, a = F.idx[f * 3], b = F.idx[f * 3 + 1], c = F.idx[f * 3 + 2]) {
    const g = F.ground[f];
    this.R.each(F.pos, a, b, c, (k, y) => {
      if (g) { if (y < this.low[k]) { this.low[k] = y; this.lowF[k] = f; } if (y > this.top[k]) this.top[k] = y; }
      if (y < this.any[k]) { this.any[k] = y; this.anyF[k] = f; }
    });
  }
  all(F: Faces, skip?: (f: number) => boolean) { for (let f = 0; f < F.n; f++) if (F.area[f] > 1e-7 && !skip?.(f)) this.face(F, f); }
}

function groups(R: Raster, on: Uint8Array, least: number): number[][] {
  const out: number[][] = [], w = R.w;
  for (let s = 0; s < on.length; s++) {
    if (on[s] !== 1) continue;
    const q = [s]; on[s] = 2;
    for (let h = 0; h < q.length; h++) {
      const k = q[h], i = k % w;
      for (let d = -w; d <= w; d += w) for (let e = -1; e <= 1; e++) {
        const m = k + d + e;
        if (i + e < 0 || i + e >= w || m < 0 || m >= on.length || on[m] !== 1) continue;
        on[m] = 2; q.push(m);
      }
    }
    if (q.length >= least) out.push(q);
  }
  return out;
}

function thin(F: Faces, list: number[], rise: number, held?: Set<number>): number[] {
  if (list.length < 8) return list.flatMap((f) => [f * 3, f * 3 + 1, f * 3 + 2]);
  const idx: number[] = [], mat: number[] = [];
  for (const f of list) { idx.push(F.idx[f * 3], F.idx[f * 3 + 1], F.idx[f * 3 + 2]); mat.push(F.job[f] * 512 + F.mat(f)); }
  const back = (c: number) => list[(c / 3) | 0] * 3 + (c % 3);
  const agree = (c: number, d: number) => {
    const a = idx[c], b = idx[d];
    if (a === b) return true;
    if (Math.abs(F.uv[a * 2] - F.uv[b * 2]) > 0.05 || Math.abs(F.uv[a * 2 + 1] - F.uv[b * 2 + 1]) > 0.05) return false;
    for (let e = 0; e < 3; e++) if (Math.abs(F.col[a * 4 + e] - F.col[b * 4 + e]) > 24 || Math.abs(F.nor[a * 3 + e] - F.nor[b * 3 + e]) > 50) return false;
    return true;
  };
  return thinSheet({ pos: F.pos, idx, mat }, { rise, aside: 0.1, agree, hold: held?.size ? (c) => held.has(back(c)) : undefined }).map(back);
}

class Made {
  m: { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[]; seen: Map<number, number> }[] = NAMES.map(() => ({ pos: [], nor: [], uv: [], col: [], idx: [], seen: new Map() }));
  add(F: Faces, tag: number, c0: number, c1: number, c2: number, drop = 0) {
    let kind = F.kind[(c0 / 3) | 0];
    const solid = kind === FRI;
    if (solid) kind = COV;
    const o = this.m[kind];
    for (const c of [c0, c1, c2]) {
      const v = F.idx[c], key = v * 2 + tag;
      let i = o.seen.get(key);
      if (i === undefined) {
        i = o.pos.length / 3; o.seen.set(key, i);
        o.pos.push(F.pos[v * 3], F.pos[v * 3 + 1] - drop, F.pos[v * 3 + 2]); o.nor.push(F.nor[v * 3], F.nor[v * 3 + 1], F.nor[v * 3 + 2]);
        o.uv.push(F.uv[v * 2], F.uv[v * 2 + 1]);
        o.col.push(F.col[v * 4], F.col[v * 4 + 1], solid ? 255 : F.col[v * 4 + 2], F.col[v * 4 + 3]);
      }
      o.idx.push(i);
    }
  }
  done(): Drawn {
    return this.m.map((o) => (o.idx.length ? { pos: new Float32Array(o.pos), nor: new Int8Array(o.nor), uv: new Float32Array(o.uv), col: new Uint8Array(o.col), idx: new Uint32Array(o.idx) } : null));
  }
}

export interface Mended { swapped: number; filled: number; before: number; after: number }

function mend(F: Field, near: Faces, far: Faces, jobs: number, cells: Cell[], around: () => Drawn[], beside: () => [Drawn, Drawn][], stat: Mended): (Drawn | null)[] {
  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const c of cells) { b.minX = Math.min(b.minX, c.b.minX); b.minZ = Math.min(b.minZ, c.b.minZ); b.maxX = Math.max(b.maxX, c.b.maxX); b.maxZ = Math.max(b.maxZ, c.b.maxZ); }
  const R = new Raster(b, cells), N = R.w * R.h, per = R.s * R.s;
  const A = new Layer(R), B = new Layer(R);
  A.all(near); B.all(far);
  const context = (L: Layer) => { for (const d of around()) for (const m of d) if (m) for (let i = 0; i + 2 < m.idx.length; i += 3) R.each(m.pos, m.idx[i], m.idx[i + 1], m.idx[i + 2], (k, y) => { if (L.anyF[k] < 0 && y < L.any[k]) L.any[k] = y; }); };
  for (let k = 0; k < N; k++) if (R.cut[k] && A.anyF[k] >= 0 && B.anyF[k] < 0) { context(B); break; }

  const off = new Uint8Array(N), reach = Math.max(1, Math.round(0.5 / R.s));
  const wet = new Map<number, number>();
  const under = (k: number) => {
    const q = Math.floor(R.x(k) / 2) * 100000 + Math.floor(R.z(k) / 2);
    let y = wet.get(q);
    if (y === undefined) { const x = R.x(k), z = R.z(k), bed = F.bed(x, z), fl = F.floor(x, z); wet.set(q, (y = fl > bed + 0.01 ? fl : -Infinity)); }
    return y;
  };
  for (let k = 0; k < N; k++) {
    if (!R.cut[k] || A.lowF[k] < 0) continue;
    const a = A.low[k], c = B.lowF[k] >= 0 ? B.low[k] : B.anyF[k] >= 0 ? B.any[k] : Infinity;
    if (c === Infinity || Math.abs(c - a) <= STRAY) continue;
    if (Math.abs(c - A.top[k]) <= STRAY || (B.lowF[k] >= 0 && Math.abs(B.top[k] - A.top[k]) <= STRAY)) continue;
    let e = Math.abs(c - a);
    const i = k % R.w;
    for (let d = -reach; d <= reach; d += reach) for (let s = -reach; s <= reach; s += reach) {
      const m = k + d * R.w + s;
      if (i + s < 0 || i + s >= R.w || m < 0 || m >= N || A.lowF[m] < 0) continue;
      e = Math.min(e, Math.abs(c - A.low[m]));
    }
    if (e <= STRAY || Math.max(a, c) <= under(k) + 0.1) continue;
    off[k] = 1;
  }
  for (let f = 0; f < near.n; f++) if (!near.ground[f] && near.area[f] > 1e-7) R.each(near.pos, near.idx[f * 3], near.idx[f * 3 + 1], near.idx[f * 3 + 2], (k, y) => {
    if (off[k] && Math.abs(y - (B.lowF[k] >= 0 ? B.low[k] : B.any[k])) <= STRAY) off[k] = 0;
  });
  const bad = new Float64Array(jobs);
  for (const q of groups(R, off, Math.ceil(STRAYED / per))) for (const k of q) {
    const fa = A.lowF[k], fb = B.lowF[k];
    bad[near.job[fa]] += per;
    if (fb >= 0 && far.job[fb] !== near.job[fa]) bad[far.job[fb]] += per;
  }
  const open = new Uint8Array(N);
  for (let k = 0; k < N; k++) if (R.cut[k] && A.lowF[k] >= 0 && B.any[k] === Infinity) open[k] = 1;
  const gap = new Float64Array(jobs);
  for (const q of groups(R, open, Math.ceil(STRAYED / per))) for (const k of q) gap[near.job[A.lowF[k]]] += per;

  const swap = new Uint8Array(jobs), drop = new Uint8Array(far.n), mark = new Int32Array(N).fill(-1);
  for (let j = 0; j < jobs; j++) if (bad[j] >= STRAYED || gap[j] >= 2 * STRAYED) swap[j] = 1;

  const twin = (f: number) => {
    if (near.kind[f] !== FRI) return false;
    const P = near.pos, a = near.idx[f * 3] * 3, c = near.idx[f * 3 + 1] * 3, d = near.idx[f * 3 + 2] * 3;
    const i = Math.floor(((P[a] + P[c] + P[d]) / 3 - R.x0) / R.s), j = Math.floor(((P[a + 2] + P[c + 2] + P[d + 2]) / 3 - R.z0) / R.s);
    if (i < 0 || j < 0 || i >= R.w || j >= R.h) return true;
    const k = j * R.w + i;
    return !R.cut[k] || (A.lowF[k] >= 0 && near.kind[A.lowF[k]] !== FRI);
  };

  const mineN = near.n, mineF = far.n;
  beside().forEach(([n, f], i) => { near.add(jobs + i, n); far.add(jobs + i, f); });
  const groundOf = (S: Faces, keep: (f: number) => boolean) => { const l: number[] = []; for (let f = 0; f < S.n; f++) if (S.ground[f] && S.area[f] > 1e-5 && keep(f)) l.push(f); return l; };
  const nearG = groundOf(near, (f) => (f < mineN ? !twin(f) : near.kind[f] !== FRI));
  const joins = joinsOf(new Cover(near, nearG), new Cover(far, groundOf(far, () => true)), nearG, (x, y, z) => { const bed = F.bed(x, z), fl = F.floor(x, z); return fl > bed + 0.01 && y < fl + 0.1; });
  const pairs = new Map<number, { a: number; b: number; a1: number; b1: number }>();
  for (const q of joins) {
    const k = q.job * 65536 + q.other;
    let p = pairs.get(k); if (!p) pairs.set(k, (p = { a: q.job, b: q.other, a1: 0, b1: 0 }));
    if (q.mine > PART) p.a1 += q.len;
    if (q.theirs > PART) p.b1 += q.len;
  }
  for (let more = true; more;) {
    more = false;
    const take = (j: number) => { if (j < jobs && !swap[j]) { swap[j] = 1; more = true; } };
    for (const { a, b, a1, b1 } of pairs.values()) {
      if (a >= jobs && b >= jobs) continue;
      if ((a >= jobs || b >= jobs) && (a1 >= LOOSE || b1 >= LOOSE)) { take(a); take(b); continue; }
      if (a < jobs && swap[a] && b1 >= LOOSE) take(b);
      if (b < jobs && swap[b] && a1 >= LOOSE) take(a);
    }
  }
  const held = new Set(joins.map((q) => q.c0));

  for (let j = 0; j < jobs; j++) {
    if (!swap[j]) continue;
    for (let f = near.from[j]; f < near.to[j]; f++) if (near.ground[f] && near.area[f] > 1e-7) R.each(near.pos, near.idx[f * 3], near.idx[f * 3 + 1], near.idx[f * 3 + 2], (k) => { mark[k] = j; });
    for (let f = far.from[j]; f < far.to[j]; f++) {
      if (!far.ground[f]) continue;
      let all = 0, kept = 0;
      R.each(far.pos, far.idx[f * 3], far.idx[f * 3 + 1], far.idx[f * 3 + 2], (k) => { all++; if (mark[k] === j) kept++; });
      if (kept >= all * 0.7) drop[f] = 1;
    }
  }

  const made: (Made | undefined)[] = new Array(jobs), C = new Layer(R);
  const get = (j: number) => {
    let m = made[j];
    if (!m) {
      m = made[j] = new Made();
      for (let f = far.from[j]; f < far.to[j]; f++) if (!drop[f]) m.add(far, 0, f * 3, f * 3 + 1, f * 3 + 2);
    }
    return m;
  };
  for (let f = 0; f < mineF; f++) if (far.area[f] > 1e-7 && !drop[f]) C.face(far, f);
  const list: number[] = [];
  for (let j = 0; j < jobs; j++) {
    if (!swap[j]) continue;
    stat.swapped++;
    get(j);
    for (let f = near.from[j]; f < near.to[j]; f++) if (near.ground[f] && !twin(f)) list.push(f);
  }
  const cs = thin(near, list, 0.15, held);
  for (let i = 0; i < cs.length; i += 3) {
    const f = (cs[i] / 3) | 0;
    get(near.job[f]).add(near, 1, cs[i], cs[i + 1], cs[i + 2]);
    C.face(near, f, near.idx[cs[i]], near.idx[cs[i + 1]], near.idx[cs[i + 2]]);
  }

  for (let k = 0; k < N; k++) if (R.cut[k] && A.anyF[k] >= 0 && C.anyF[k] < 0) { context(C); break; }
  const left = new Uint8Array(N);
  for (let k = 0; k < N; k++) if (R.cut[k] && A.anyF[k] >= 0 && C.any[k] === Infinity) left[k] = 1;
  const fill = new Map<number, Set<number>>();
  for (const q of groups(R, left, Math.max(1, Math.ceil(OPEN / per)))) {
    stat.filled++;
    for (const k of q) {
      const f = A.anyF[k], j = near.job[f];
      let s = fill.get(j); if (!s) fill.set(j, (s = new Set()));
      s.add(f);
    }
  }
  for (const [j, s] of fill) {
    const m = get(j), cs = thin(near, [...s].sort((p, q) => p - q), 0.2);
    for (let i = 0; i < cs.length; i += 3) m.add(near, 1, cs[i], cs[i + 1], cs[i + 2], swap[j] ? 0 : UNDER);
  }
  const out: (Drawn | null)[] = [];
  for (let j = 0; j < jobs; j++) {
    const d = made[j]?.done() ?? null;
    stat.before += far.to[j] - far.from[j];
    stat.after += d ? d.reduce((n, q) => n + (q ? q.idx.length / 3 : 0), 0) : far.to[j] - far.from[j];
    out.push(d);
  }
  return out;
}

function emit(o: Sink, d: Drawn) {
  d.forEach((m, k) => { if (m) put(k === G ? o.world.g : k === FLAT ? o.flat : k === BIG ? o.big : k === MID ? o.mid : k === SOL ? o.world.s : o.own(NAMES[k]), m); });
  for (const [name, m] of d.other ?? []) put(o.own(name), m);
}
function put(to: Mesh, m: MeshData) {
  const n = to.n;
  for (let i = 0; i < m.pos.length; i++) { to.pos.push(m.pos[i]); to.nor.push(m.nor[i]); }
  for (let i = 0; i < m.uv.length; i++) to.uv.push(m.uv[i]);
  for (let i = 0; i < m.col.length; i++) to.col.push(m.col[i]);
  for (let i = 0; i < m.idx.length; i++) to.idx.push(m.idx[i] + n);
}

interface Stretch { key: string; draws: Draw[]; at: [number, number][]; cells: Cell[]; b: Bounds; made?: (Drawn | null)[]; given: Set<number> }

export const mended = new WeakMap<InfraPlan, Map<string, Mended>>();

export function ownersOf(p: InfraPlan, built: Creek[], owner = new Map<Job, Creek>()) {
  const by = new Map<Draw, Creek>();
  for (const c of built) { for (const d of c.base) by.set(d, c); for (const j of c.jobs) by.set(j.draw, c); }
  for (const jobs of p.jobs.values()) for (const j of jobs) { const c = by.get(j.draw); if (c) owner.set(j, c); }
  return owner;
}

export function mendFar(p: InfraPlan, F: Field, built: Creek[], owner: Map<Job, Creek>) {
  const all = new Map<Creek, Stretch>(), stats = new Map<string, Mended>();
  mended.set(p, stats);
  for (const c of built) {
    if (c.mode !== 'lowered') continue;
    const cells = [...F.list.filter((B) => B.S.key === c.key).flatMap((B) => B.cells), ...c.patches.flatMap((q) => q.cells)];
    if (!cells.length) continue;
    const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    for (const q of cells) { b.minX = Math.min(b.minX, q.b.minX); b.minZ = Math.min(b.minZ, q.b.minZ); b.maxX = Math.max(b.maxX, q.b.maxX); b.maxZ = Math.max(b.maxZ, q.b.maxZ); }
    all.set(c, { key: c.key, draws: [], at: [], cells, b, given: new Set() });
  }
  const t = p.M.t, list = [...all.values()];
  const work = (S: Stretch, world: Out) => {
    const stat: Mended = { swapped: 0, filled: 0, before: 0, after: 0 };
    try {
      const near = new Faces(), far = new Faces(), drawn: Drawn[] = [];
      S.draws.forEach((d, j) => { near.add(j, draw(t, p.quality, d, 0, world)); far.add(j, (drawn[j] = draw(t, p.quality, d, 1, world))); });
      const theirs = new Map<Draw, Drawn>(), farOf = (d: Draw) => { let m = theirs.get(d); if (!m) theirs.set(d, (m = draw(t, p.quality, d, 1, world))); return m; };
      const close = (pad: number) => list.flatMap((O) => (O !== S && overlap(O.b, S.b, pad) ? O.draws.filter((_, j) => { const [x, z] = O.at[j]; return x > S.b.minX - 60 && x < S.b.maxX + 60 && z > S.b.minZ - 60 && z < S.b.maxZ + 60; }) : []));
      let around: Drawn[] | undefined;
      const others = () => (around ??= close(10).map(farOf));
      const beside = () => close(2).flatMap((d): [Drawn, Drawn][] => {
        const f = farOf(d), box = boxOf(f);
        if (box && !overlap(box, S.b, 2)) return [];
        const n = draw(t, p.quality, d, 0, world), nb = box ?? boxOf(n);
        return nb && overlap(nb, S.b, 2) ? [[n, f]] : [];
      });
      S.made = mend(F, near, far, S.draws.length, S.cells, others, beside, stat).map((m, j) => { if (drawn[j].failed) return null; if (!m) return drawn[j]; if (drawn[j].other) m.other = drawn[j].other; return m; });
    } catch (e) { console.error(`[creek] ${S.key} far ground`, e); S.made = S.draws.map(() => null); }
    S.given.clear();
    stats.set(S.key, stat);
  };
  const moved: Job[] = [];
  for (const [key, jobs] of p.jobs) {
    let keep = jobs;
    for (const job of jobs) {
      const c = owner.get(job), S = c && all.get(c);
      if (!S) continue;
      const d = job.draw, j = S.draws.push(d) - 1;
      S.at.push([job.x, job.z]);
      job.draw = (o) => {
        if (o.lod !== 1 || !o.world?.g || !o.world.s) return d(o);
        if (!S.made) work(S, o.world);
        const m = S.made![j];
        if (m) emit(o, m); else d(o);
        if (S.given.add(j).size === S.draws.length) S.made = undefined;
      };
      const b = S.b;
      if (Math.hypot(Math.max(b.minX - job.x, 0, job.x - b.maxX), Math.max(b.minZ - job.z, 0, job.z - b.maxZ)) > 100) {
        const spot = centre(draw(t, p.quality, d, 1, { g: new Mesh(t), s: new Mesh(t), lod: 1 })) ?? centre(draw(t, p.quality, d, 0, { g: new Mesh(t), s: new Mesh(t), lod: 0 }));
        if (spot && p.key(spot[0], spot[1]) !== key) { job.x = spot[0]; job.z = spot[1]; S.at[j] = spot; keep = keep.filter((q) => q !== job); moved.push(job); }
      }
    }
    if (keep !== jobs) { if (keep.length) p.jobs.set(key, keep); else p.jobs.delete(key); }
  }
  for (const job of moved) { const k = p.key(job.x, job.z), l = p.jobs.get(k); if (l) l.push(job); else p.jobs.set(k, [job]); }
}

const GROUNDS = [G, FLAT, COV, FRI], EVERY = NAMES.map((_, k) => k);
function boxOf(d: Drawn, kinds = GROUNDS): Bounds | undefined {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const k of kinds) { const m = d[k]; if (m) for (let i = 0; i < m.pos.length; i += 3) { x0 = Math.min(x0, m.pos[i]); x1 = Math.max(x1, m.pos[i]); z0 = Math.min(z0, m.pos[i + 2]); z1 = Math.max(z1, m.pos[i + 2]); } }
  return x0 <= x1 ? { minX: x0, minZ: z0, maxX: x1, maxZ: z1 } : undefined;
}
function centre(d: Drawn): [number, number] | undefined {
  const b = boxOf(d, EVERY);
  return b && [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
}
