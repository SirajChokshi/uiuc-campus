

import * as THREE from 'three/webgpu';
import { occlusion, type Occlusion } from '../../../core/occlusion.ts';
import { fillsFor } from '../../../core/seamless/leave-ahead.ts';
import type { Spot } from '../fixtures.ts';
import { goesToGpu, onGpu, staging, type OnGpu } from '../hillclimb/mem-sign.ts';
import type { Copy, Merged, Mode } from './merge.ts';
import { sliceX, sliceY, slid } from './spec.ts';

export const STRIDE = 12;
const BLOCK: Record<Mode, number> = { solid: 1 << 16, double: 1 << 13, cut: 1 << 13 };
const CASTERS: Record<Mode, number> = { solid: 1 << 15, double: 1 << 12, cut: 1 << 12 };
const CELL = 6, HEAVY = 900;
const PAD = 0.5, SLACK = 2, SURPLUS = 0.15, HOLES = 0.1;

type Index = Uint16Array | Uint32Array;
interface Unit { at: number; b: Float32Array; slots: Slot[]; n: number; on: boolean; cell?: number }
interface Slot { s: Spot; of: Merged; home: Block; at: number; nv: number; ni: number; pos: number; key: number; b: Float32Array; unit: Unit; mark: number;   c?: Copy }
type Walls = Pick<Occlusion, 'hidesBox'>;

export class Sight {
  readonly planes = new Float64Array(24);
  walls: Walls | null = null;
  readonly matrix = new THREE.Matrix4();
  set(f: THREE.Frustum, walls: Walls | null) {
    for (let i = 0; i < 6; i++) { const p = f.planes[i], k = i * 4; this.planes[k] = p.normal.x; this.planes[k + 1] = p.normal.y; this.planes[k + 2] = p.normal.z; this.planes[k + 3] = p.constant; }
    this.walls = walls;
  }
  sees(B: Float32Array, out: number, behind: number) {
    const P = this.planes, x0 = B[0], y0 = B[1], z0 = B[2], x1 = B[3], y1 = B[4], z1 = B[5];
    let inside = true;
    for (let i = 0; i < 24; i += 4) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x * (x > 0 ? x1 : x0) + y * (y > 0 ? y1 : y0) + z * (z > 0 ? z1 : z0) + P[i + 3] < -out) { inside = false; break; }
    }
    return inside && (!this.walls || !this.walls.hidesBox(x0 - behind, y0 - behind, z0 - behind, x1 + behind, y1 + behind, z1 + behind));
  }
}

class Edits {
  private a: THREE.BufferAttribute | THREE.InterleavedBuffer;
  private marks: Uint8Array;
  private g: number;
  private lo = Infinity; private hi = -1;
  constructor(a: THREE.BufferAttribute | THREE.InterleavedBuffer, granule: number) { this.a = a; this.g = granule; this.marks = new Uint8Array(Math.ceil(a.array.length / granule)); }
  mark(from: number, n: number) {
    if (n <= 0) return;
    const i = Math.floor(from / this.g), j = Math.min(this.marks.length - 1, Math.floor((from + n - 1) / this.g));
    this.marks.fill(1, i, j + 1);
    if (i < this.lo) this.lo = i; if (j > this.hi) this.hi = j;
  }
  flush() {
    if (this.hi < 0) return;
    const M = this.marks, len = this.a.array.length, R = this.a.updateRanges;
    for (let i = this.lo; i <= this.hi; i++) {
      if (!M[i]) continue;
      const s = i;
      while (i < this.hi && (M[i + 1] || (i + 2 <= this.hi && M[i + 2]))) i++;
      M.fill(0, s, i + 1);
      R.push({ start: s * this.g, count: Math.min(len, (i + 1) * this.g) - s * this.g });
    }
    for (let gap = this.g * 4; R.length > 24; gap *= 4) join(R, gap);
    this.lo = Infinity; this.hi = -1;
    this.a.needsUpdate = true;
  }
}

function join(R: { start: number; count: number }[], gap: number) {
  R.sort((p, q) => p.start - q.start);
  let k = 0;
  for (let i = 1; i < R.length; i++) {
    const p = R[k], q = R[i], end = q.start + q.count;
    if (q.start <= p.start + p.count + gap) p.count = Math.max(p.count, end - p.start);
    else R[++k] = q;
  }
  R.length = k + 1;
}

const indices = (n: number, wide: boolean): Index => (wide ? new Uint32Array(n) : new Uint16Array(n));

function shape(data: Float32Array, g: THREE.BufferGeometry = new THREE.BufferGeometry()) {
  const buf = new THREE.InterleavedBuffer(data, STRIDE);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(buf, 3, 3));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(buf, 2, 6));
  g.setAttribute('tint', new THREE.InterleavedBufferAttribute(buf, 4, 8));
  return buf;
}

function index(of: Merged, mode: Mode, at: number, out: Index, o: number) {
  const pieces = of.pieces;
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (q.mode !== mode) continue;
    const ix = q.ix;
    for (let k = 0; k < ix.length; k++) out[o++] = ix[k] + at;
    at += q.v.length / STRIDE;
  }
}

function place(c: Copy, mode: Mode, out: Float32Array, at: number, b: Float32Array) {
  const { s, margins: M } = c, sx = s.scale[0], sy = s.scale[1], sz = s.scale[2], co = Math.cos(s.yaw), si = Math.sin(s.yaw);
  const sliced = !!M?.border, px = s.x, py = s.y, pz = s.z;
  let o = at * STRIDE, lx = NaN, rx = 0, ly = NaN, ry = 0;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const pieces = c.of.pieces;
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i];
    if (q.mode !== mode) continue;
    const v = q.v, k = q.tinted ? c.color(i) : undefined, kr = k ? k.r : 1, kg = k ? k.g : 1, kb = k ? k.b : 1;
    for (let a = 0; a < v.length; a += STRIDE, o += STRIDE) {
      let x = v[a] * sx, y = v[a + 1] * sy;
      if (sliced) {
        if (v[a] !== lx) { lx = v[a]; rx = sliceX(M, lx, sx); }
        if (v[a + 1] !== ly) { ly = v[a + 1]; ry = slid(M!, sy, sliceY(M, ly, sy), s.slide); }
        x = rx; y = ry;
      }
      const z = v[a + 2] * sz, nx = v[a + 3] / sx, ny = v[a + 4] / sy, nz = v[a + 5] / sz;
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      const X = px + x * co + z * si, Y = py + y, Z = pz - x * si + z * co;
      out[o] = X; out[o + 1] = Y; out[o + 2] = Z;
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z;
      out[o + 3] = (nx * co + nz * si) * l; out[o + 4] = ny * l; out[o + 5] = (nz * co - nx * si) * l;
      out[o + 6] = v[a + 6]; out[o + 7] = v[a + 7];
      out[o + 8] = v[a + 8] * kr; out[o + 9] = v[a + 9] * kg; out[o + 10] = v[a + 10] * kb; out[o + 11] = v[a + 11];
    }
  }
  b[0] = x0; b[1] = y0; b[2] = z0; b[3] = x1; b[4] = y1; b[5] = z1;
}

class Spans {
  private free: { at: number; n: number }[];
  constructor(n: number) { this.free = [{ at: 0, n }]; }
  take(n: number) {
    const F = this.free;
    let best = -1;
    for (let i = 0; i < F.length; i++) if (F[i].n >= n && (best < 0 || F[i].n < F[best].n)) best = i;
    if (best < 0) return -1;
    const f = F[best], at = f.at;
    f.at += n; f.n -= n;
    if (!f.n) F.splice(best, 1);
    return at;
  }
  give(at: number, n: number) {
    const F = this.free;
    let lo = 0, hi = F.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (F[m].at < at) lo = m + 1; else hi = m; }
    const p = F[lo - 1], q = F[lo], left = p && p.at + p.n === at, right = q && at + n === q.at;
    if (left && right) { p.n += n + q.n; F.splice(lo, 1); }
    else if (left) p.n += n;
    else if (right) { q.at = at; q.n += n; }
    else F.splice(lo, 0, { at, n });
  }
}


export const retainedStats = { written: 0, refills: 0, refilled: 0, blocks: 0 };

const VP = new THREE.Matrix4(), VIEW = new THREE.Frustum();
const CAST = new Sight(), BOUNDS = new Float32Array(6);
const morton = (x: number, z: number) => { let k = 0; for (let i = 0; i < 12; i++) k |= ((x >> i) & 1) << (2 * i) | ((z >> i) & 1) << (2 * i + 1); return k; };
const keyOf = (b: Float32Array) => morton(Math.floor((b[0] + b[3]) / 8) + 2048, Math.floor((b[2] + b[5]) / 8) + 2048);

class Block {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  data: Float32Array;
  private gpu: OnGpu | null = null;
  readonly wide: boolean;
  readonly casts: boolean;
  readonly slots = new Set<Slot>();
  private mode: Mode;
  private verts: Spans;
  private left: number;
  private index: Index;
  private vedits: Edits | null = null;
  private iedits: Edits;
  private cells = new Map<number, Unit>();
  private units: Unit[] = [];
  private stale = new Set<Unit>();
  pending = true;
  private list: Slot[] = [];
  private joining: Slot[] = [];
  private end = 0;
  private leaving = 0;
  private cap: number;
  private casters: Slot[] = [];
  private ends: number[] = [0];
  private castN = 0;
  private recast = false;

  constructor(mode: Mode, mat: THREE.Material, nv: number, ni: number, casts: boolean, parent: THREE.Object3D) {
    const m = (this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat));
    m.name = `signage-merged-${mode}`; m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false;
    m.userData.mode = mode;
    this.mode = mode; this.casts = casts; this.wide = nv > 65536; this.cap = this.left = ni;
    if (casts) {
      m.onBeforeShadow = (_r, _o, cam, light) => this.cast((cam as THREE.OrthographicCamera)?.isOrthographicCamera ? cam : light ?? cam);
      m.onAfterShadow = () => this.range(0, this.end);
    } else m.castShadow = false;
    const away = goesToGpu(parent);
    this.data = new Float32Array(away ? 0 : nv * STRIDE); this.verts = new Spans(nv);
    this.index = indices(casts ? ni * 2 : ni, this.wide);
    const g = m.geometry, ix = new THREE.BufferAttribute(this.index, 1), buf = shape(this.data, g);
    this.iedits = new Edits(ix, 1024);
    g.setIndex(ix);
    if (away) this.gpu = onGpu(parent, g, buf, nv * STRIDE, (out) => { for (const s of this.slots) place(s.c!, mode, out, s.at, BOUNDS); }, (a) => {
      this.gpu = null; this.data = a; this.vedits = new Edits(buf, 256 * STRIDE);
      for (const s of this.slots) s.c = undefined;
    });
    else this.vedits = new Edits(buf, 256 * STRIDE);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e4, -1e3, -1e4), new THREE.Vector3(1e4, 1e3, 1e4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.5e4);
    this.range(0, 0);
    fillsFor(m, (view, walls) => { const s = new Sight(); s.set(view, walls); return this.units.some((u) => s.sees(u.b, PAD, PAD)); });
    retainedStats.blocks++;
  }

  get drawn() { return this.end; }
  get bytes() { return (this.gpu ? this.gpu.bytes : this.data.byteLength) + this.index.byteLength; }

  write(c: Copy, at: number, nv: number, b: Float32Array) {
    if (!this.gpu) { place(c, this.mode, this.data, at, b); return; }
    const o = this.gpu.open(at * STRIDE, nv * STRIDE);
    place(c, this.mode, staging(), o / STRIDE, b);
  }

  dispose() { this.gpu?.release(); this.mesh.geometry.dispose(); }
  private range(from: number, n: number) { const g = this.mesh.geometry; g.setDrawRange(n ? from : 0, n); g.instanceCount = n ? 1 : 0; }

  room(nv: number, ni: number) {
    if (ni > this.left) return -1;
    const at = this.verts.take(nv);
    if (at >= 0) this.left -= ni;
    return at;
  }

  keep(c: Copy, at: number, nv: number, ni: number, b: Float32Array, mark: number): Slot {
    this.vedits?.mark(at * STRIDE, nv * STRIDE);
    retainedStats.written += nv;
    let unit: Unit | undefined;
    if (ni < HEAVY) {
      const cell = (Math.floor((b[0] + b[3]) / 2 / CELL) + 4096) * 8192 + Math.floor((b[2] + b[5]) / 2 / CELL) + 4096;
      if (!(unit = this.cells.get(cell))) this.cells.set(cell, (unit = this.unit(new Float32Array(6), cell)));
      this.stale.add(unit);
    } else unit = this.unit(b);
    const s: Slot = { s: c.s, of: c.of, home: this, at, nv, ni, pos: -1, key: this.casts ? keyOf(b) : 0, b, unit, mark, c: this.gpu ? c : undefined };
    unit.slots.push(s); unit.n += ni; this.slots.add(s);
    if (unit.on) this.joining.push(s);
    else this.pending = true;
    this.recast = this.casts;
    return s;
  }

  private unit(b: Float32Array, cell?: number): Unit { const u: Unit = { at: this.units.length, b, slots: [], n: 0, on: false, cell }; this.units.push(u); return u; }

  private leave(s: Slot) { if (s.pos >= 0) { s.pos = -1; this.leaving += s.ni; } }

  drop(s: Slot) {
    this.slots.delete(s); this.verts.give(s.at, s.nv); this.left += s.ni;
    this.leave(s); s.mark = -1;
    const u = s.unit;
    this.recast = this.casts;
    if (u.slots.length > 1) { u.slots.splice(u.slots.indexOf(s), 1); u.n -= s.ni; this.stale.add(u); return; }
    u.slots.length = 0;
    if (u.cell !== undefined) { this.cells.delete(u.cell); this.stale.delete(u); }
    const last = this.units.pop()!;
    if (last !== u) { this.units[u.at] = last; last.at = u.at; }
  }

  settle() {
    this.gpu?.flush();
    for (const u of this.stale) {
      const B = u.b;
      B.set(u.slots[0].b);
      for (const { b } of u.slots) for (let a = 0; a < 3; a++) { if (b[a] < B[a]) B[a] = b[a]; if (b[a + 3] > B[a + 3]) B[a + 3] = b[a + 3]; }
    }
    if (this.stale.size) this.pending = true;
    this.stale.clear();
    if (this.recast) this.lay();
  }

  select(sight: Sight | null) {
    const U = this.units;
    let redo = this.pending, extra = 0;
    for (let i = 0; i < U.length && !redo; i++) {
      const u = U[i], v = !sight || sight.sees(u.b, PAD, PAD);
      if (v ? !u.on : u.on && (extra += u.n) > this.end * SURPLUS) redo = true;
    }
    if (redo) {
      this.pending = false;
      for (let i = 0; i < U.length; i++) {
        const u = U[i], on = !sight || sight.sees(u.b, PAD + SLACK, PAD + SLACK / 2);
        if (on === u.on) continue;
        u.on = on;
        for (let k = 0; k < u.slots.length; k++) { const s = u.slots[k]; if (on) this.joining.push(s); else this.leave(s); }
      }
    }
    if (this.leaving || this.joining.length) this.edit();
    this.vedits?.flush(); this.iedits.flush();
    this.range(0, this.end);
  }

  private put(s: Slot, at: number) { index(s.of, this.mode, s.at, this.index, at); s.pos = at; this.iedits.mark(at, s.ni); retainedStats.refilled += s.ni; }

  private edit() {
    retainedStats.refills++;
    const add: Slot[] = [];
    let arriving = 0;
    for (const s of this.joining) if (s.mark >= 0 && s.unit.on && s.pos === -1) { s.pos = -2; add.push(s); arriving += s.ni; }
    this.joining.length = 0;
    const live: Slot[] = [], fresh: Slot[] = [];
    let kept = 0, end = 0;
    if (this.leaving) {
      for (const s of this.list) if (s.pos >= 0) { live.push(s); kept += s.ni; end = s.pos + s.ni; }
    } else { this.append(add); return; }
    this.leaving = 0;
    if (kept < (kept + arriving) * 0.5 || kept < end * 0.4) { this.relay(live.concat(add)); return; }
    add.sort((p, q) => q.ni - p.ni);
    const open = Int32Array.from({ length: add.length + 1 }, (_, k) => k);
    const next = (k: number): number => { while (open[k] !== k) { open[k] = open[open[k]]; k = open[k]; } return k; };
    const fit = (room: number) => {
      let lo = 0, hi = add.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (add[m].ni > room) lo = m + 1; else hi = m; }
      return next(lo);
    };
    const holes: number[] = [];
    let at = 0, last = live.length - 1;
    for (let i = 0; i <= last; i++) {
      const to = live[i].pos;
      while (at < to) {
        const k = fit(to - at);
        if (k < add.length) { const s = add[k]; open[k] = k + 1; this.put(s, at); fresh.push(s); at += s.ni; continue; }
        const t = live[last];
        if (last === i || t.ni > to - at) break;
        last--;
        this.put(t, at); fresh.push(t); at += t.ni;
      }
      if (at < to) holes.push(at, to);
      at = to + live[i].ni;
    }
    end = at;
    live.length = last + 1;
    for (let k = next(0); k < add.length; k = next(k + 1)) { const s = add[k]; this.put(s, end); fresh.push(s); end += s.ni; }
    let dead = 0;
    for (let h = 0; h < holes.length; h += 2) dead += holes[h + 1] - holes[h];
    const all = live.concat(fresh).sort((p, q) => p.pos - q.pos);
    if (dead > end * HOLES) { this.relay(all); return; }
    for (let h = 0; h < holes.length; h += 2) { this.index.fill(0, holes[h], holes[h + 1]); this.iedits.mark(holes[h], holes[h + 1] - holes[h]); }
    this.list = all; this.end = end;
  }

  private append(add: Slot[]) {
    for (const s of add) { this.put(s, this.end); this.end += s.ni; this.list.push(s); }
  }

  private relay(all: Slot[]) {
    let o = 0;
    for (const s of all) {
      if (s.pos !== o) this.put(s, o);
      o += s.ni;
    }
    this.list = all; this.end = o;
  }

  private lay() {
    this.recast = false;
    const L = [...this.slots].sort((p, q) => p.key - q.key || p.at - q.at), E = [this.cap];
    let o = this.cap, dirty = -1;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      if (dirty < 0 && this.casters[i] !== s) dirty = o;
      if (dirty >= 0) index(s.of, this.mode, s.at, this.index, o);
      o += s.ni; E.push(o);
    }
    if (dirty >= 0) this.iedits.mark(dirty, o - dirty);
    this.casters = L; this.ends = E; this.castN = o - this.cap;
    this.mesh.castShadow = this.castN > 0;
  }

  private cast(cam: THREE.Camera | undefined) {
    const L = this.casters;
    let i = 0, j = L.length - 1;
    if (cam?.projectionMatrix && L.length) {
      CAST.set(VIEW.setFromProjectionMatrix(VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth), null);
      while (i <= j && !CAST.sees(L[i].b, 1, 0)) i++;
      while (j > i && !CAST.sees(L[j].b, 1, 0)) j--;
    }
    this.range(this.ends[i], this.ends[j + 1] - this.ends[i]);
  }
}

export class Retained {
  private mode: Mode;
  private mat: THREE.Material;
  private parent: THREE.Object3D;
  private blocks: Block[] = [];
  private slots = new Map<Spot, Slot>();
  private fresh: Copy[] = [];
  private total = 0;
  private mark = 0;
  private sight: Sight | null = null;

  constructor(mode: Mode, mat: THREE.Material, parent: THREE.Object3D) {
    this.mode = mode; this.mat = mat; this.parent = parent;
  }

  get size() { return this.slots.size; }
  get triangles() { return this.total / 3; }
  get drawn() { return this.blocks.reduce((t, b) => t + b.drawn, 0) / 3; }
  get bytes() { return this.blocks.reduce((t, b) => t + b.bytes, 0); }

  begin() { this.mark++; this.fresh.length = 0; }

  want(c: Copy) {
    const s = this.slots.get(c.s);
    if (s && s.of === c.of && s.home.casts === c.cast && s.mark !== this.mark) { s.mark = this.mark; return; }
    this.fresh.push(c);
  }

  end() {
    for (const s of this.slots.values()) if (s.mark !== this.mark) { s.home.drop(s); this.slots.delete(s.s); this.total -= s.ni; }
    for (const c of this.fresh) this.add(c);
    this.fresh.length = 0;
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const B = this.blocks[i];
      B.settle();
      if (B.slots.size) {
        if (!B.mesh.parent) this.parent.add(B.mesh);
        B.select(this.sight);
        continue;
      }
      B.mesh.removeFromParent();
      if (this.blocks.some((o, j) => j < i && o.casts === B.casts)) { B.dispose(); this.blocks.splice(i, 1); }
      else B.select(this.sight);
    }
  }

  private find(nv: number, ni: number, casts: boolean): [Block, number] {
    for (const B of this.blocks) if (B.casts === casts) { const at = B.room(nv, ni); if (at >= 0) return [B, at]; }
    const V = Math.max((casts ? CASTERS : BLOCK)[this.mode], nv);
    const I = 6 * Math.ceil(Math.max(ni, V * Math.max(3.5, ni / nv + 0.5)) / 6), B = new Block(this.mode, this.mat, V, I, casts, this.parent);
    this.blocks.push(B);
    return [B, B.room(nv, ni)];
  }

  private add(c: Copy) {
    let nv = 0, ni = 0;
    for (const q of c.of.pieces) if (q.mode === this.mode) { nv += q.v.length / STRIDE; ni += q.ix.length; }
    if (!nv || !ni || this.slots.has(c.s)) return;
    const b = new Float32Array(6);
    const [B, at] = this.find(nv, ni, c.cast);
    B.write(c, at, nv, b);
    this.slots.set(c.s, B.keep(c, at, nv, ni, b, this.mark));
    this.total += ni;
  }

  select(sight: Sight | null) {
    this.sight = sight;
    for (const B of this.blocks) if (B.slots.size) B.select(sight);
  }
}

export function watch(scene: THREE.Scene, camera: THREE.Camera, f: (s: Sight) => void) {
  const before = scene.onBeforeRender, sight = new Sight(), m = new THREE.Matrix4();
  let rev = -1;
  scene.onBeforeRender = function (...args: Parameters<THREE.Scene['onBeforeRender']>) {
    before.apply(this, args);
    if (args[2] !== camera) return;
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const w = occlusion(camera), r = w ? w.revision : -1;
    if ((w !== null) === (sight.walls !== null) && r === rev && m.equals(sight.matrix)) return;
    rev = r; sight.matrix.copy(m);
    sight.set(VIEW.setFromProjectionMatrix(m, camera.coordinateSystem, camera.reversedDepth), w);
    f(sight);
  };
}
