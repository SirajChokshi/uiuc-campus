
import * as THREE from 'three/webgpu';
import { alongOf, asideOf, type Axes } from './walkin-portal-scan.ts';

const REACH = 14, CELL = 0.1;
const PROUD = 0.25;
const PANE = 0.08;
const WALL = 0.35;
const SKIN = 0.04;
const BATCH = 6000;

type Ring = readonly (readonly [number, number])[];
export interface Span { s0: number; s1: number; a: number; door?: boolean }

export class Front {
  private edge = new Float32Array(Math.round((2 * REACH) / CELL));
  private skin = new Float32Array(this.edge.length);
  readonly from: number;

  constructor(rings: readonly Ring[], spans: readonly Span[], door: number) {
    const E = this.edge, n = E.length, raw = new Float32Array(n).fill(-Infinity);
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [a0, s0] = r[j], [a1, s1] = r[i];
      if (s0 === s1) continue;
      const lo = Math.max(0, Math.ceil((Math.min(s0, s1) + REACH) / CELL - 0.5)), hi = Math.min(n - 1, Math.floor((Math.max(s0, s1) + REACH) / CELL - 0.5));
      for (let c = lo; c <= hi; c++) {
        const a = a0 + ((a1 - a0) * (at(c) - s0)) / (s1 - s0);
        if (a > raw[c]) raw[c] = a;
      }
    }
    for (let c = 0; c < n; c++) this.skin[c] = Math.max(door, raw[c]) + SKIN;
    const k = Math.round(WALL / CELL);
    for (let c = 0; c < n; c++) {
      let m = -Infinity;
      for (let q = Math.max(0, c - k); q <= Math.min(n - 1, c + k); q++) if (raw[q] > m) m = raw[q];
      E[c] = Math.max(door, m) + WALL;
    }
    for (const p of spans) {
      const lim = p.a + (p.door ? PROUD : PANE);
      for (let c = Math.max(0, col(p.s0 + 0.05)); c <= Math.min(n - 1, col(p.s1 - 0.05)); c++) {
        if (raw[c] > p.a + 0.6) continue;
        E[c] = Math.max(lim, door + (p.door ? PROUD : 0));
        this.skin[c] = Math.max(this.skin[c], E[c]);
      }
    }
    this.from = door + PROUD * 0.5;
    for (let c = 0; c < n; c++) if (E[c] < this.from) E[c] = this.from;
  }

  out(a: number, s: number) {
    if (a <= this.from) return false;
    const c = col(s);
    return c >= 0 && c < this.edge.length && a > this.edge[c];
  }

  covers(t: ArrayLike<number>, facing = false) {
    if (t[0] <= this.from && t[3] <= this.from && t[6] <= this.from) return false;
    const ca = (t[0] + t[3] + t[6]) / 3, cs = (t[1] + t[4] + t[7]) / 3;
    if (facing && ca > this.from) { const c = col(cs); if (c >= 0 && c < this.skin.length && ca > this.skin[c]) return true; }
    let n = this.out(ca, cs) ? 2 : 0;
    for (let k = 0; k < 9; k += 3) {
      const j = (k + 3) % 9;
      if (this.out(ca + (t[k] - ca) * 0.7, cs + (t[k + 1] - cs) * 0.7)) n++;
      if (this.out(ca + ((t[k] + t[j]) / 2 - ca) * 0.7, cs + ((t[k + 1] + t[j + 1]) / 2 - cs) * 0.7)) n++;
    }
    return n >= 5;
  }
}
const at = (c: number) => (c + 0.5) * CELL - REACH;
const col = (s: number) => Math.floor((s + REACH) / CELL);

export const ringIn = (f: Axes, r: readonly (readonly number[])[]): Ring => r.map(([x, z]) => [alongOf(f, x, z), asideOf(f, x, z)] as [number, number]);

export interface Cut { m: THREE.Mesh; g: THREE.BufferGeometry;   at: Uint32Array; all: boolean }

export function* outdoor(meshes: readonly THREE.Mesh[], f: Axes, frontAt: (y: number) => Front, from: number, whole: (m: THREE.Mesh) => THREE.BufferGeometry = (m) => m.geometry): Generator<void, Cut[]> {
  const cuts: Cut[] = [], t = new Float64Array(9), box = new THREE.Box3(), v = new THREE.Vector3(), size = new THREE.Vector3();
  let work = 0;
  for (const m of meshes) {
    const g = whole(m) as THREE.InstancedBufferGeometry, im = m as THREE.InstancedMesh;
    const P = g.attributes.position as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
    if (!P?.array?.length || g.isInstancedBufferGeometry || (g.index && !g.index.array?.length) || g.groups.length > 1) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    m.updateWorldMatrix(true, false);
    const reach = (b: THREE.Box3, M: THREE.Matrix4) => {
      let hi = -Infinity;
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(M); hi = Math.max(hi, alongOf(f, v.x, v.z)); }
      return hi;
    };
    if (im.isInstancedMesh) {
      if (!im.boundingBox) im.computeBoundingBox();
      box.copy(im.boundingBox!).applyMatrix4(m.matrixWorld).getCenter(v);
      const a = alongOf(f, v.x, v.z);
      if (a > from && box.getSize(size).length() < 4 && frontAt(v.y - f.y).out(a, asideOf(f, v.x, v.z))) cuts.push({ m, g, at: new Uint32Array(0), all: true });
      continue;
    }
    if (reach(g.boundingBox!, m.matrixWorld) <= from) continue;
    const e = m.matrixWorld.elements, ox = e[12] - f.x, oy = e[13] - f.y, oz = e[14] - f.z;
    const A0 = e[0] * f.nx + e[2] * f.nz, A1 = e[4] * f.nx + e[6] * f.nz, A2 = e[8] * f.nx + e[10] * f.nz, A3 = ox * f.nx + oz * f.nz;
    const S0 = e[2] * f.nx - e[0] * f.nz, S1 = e[6] * f.nx - e[4] * f.nz, S2 = e[10] * f.nx - e[8] * f.nz, S3 = oz * f.nx - ox * f.nz;
    const il = (P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (P as THREE.InterleavedBufferAttribute) : null;
    const arr = P.array, fast = arr instanceof Float32Array && !P.normalized, st = il ? il.data.stride : P.itemSize, off = il ? il.offset : 0;
    const idx = g.index?.array ?? null, n = idx ? idx.length : P.count, gone: number[] = [];
    const side = (m.material as THREE.Material).side, turn = (m.matrixWorld.determinant() < 0) !== (side === THREE.BackSide) ? -1 : 1;
    let live = 0;
    for (let i = 0; i + 2 < n; i += 3) {
      if (++work > BATCH) { work = 0; yield; if (!P.array?.length || (g.index && g.index.array !== idx)) { gone.length = 0; break; } }
      const i0 = idx ? idx[i] : i, i1 = idx ? idx[i + 1] : i + 1, i2 = idx ? idx[i + 2] : i + 2;
      if (i0 === i1 || i1 === i2) continue;
      live++;
      for (let k = 0; k < 3; k++) {
        const q = k === 0 ? i0 : k === 1 ? i1 : i2, o = q * st + off;
        const x = fast ? arr[o] : P.getX(q), y = fast ? arr[o + 1] : P.getY(q), z = fast ? arr[o + 2] : P.getZ(q);
        t[k * 3] = A0 * x + A1 * y + A2 * z + A3; t[k * 3 + 1] = S0 * x + S1 * y + S2 * z + S3; t[k * 3 + 2] = e[1] * x + e[5] * y + e[9] * z + oy;
      }
      if (t[0] <= from && t[3] <= from && t[6] <= from) continue;
      let facing = false;
      if (side !== THREE.DoubleSide) {
        const ua = t[3] - t[0], us = t[4] - t[1], uy = t[5] - t[2], va = t[6] - t[0], vs = t[7] - t[1], vy = t[8] - t[2];
        const na = -(us * vy - uy * vs) * turn, ns = ua * vy - uy * va, ny = ua * vs - us * va;
        facing = na > 0 && na * na > 0.8 * (na * na + ns * ns + ny * ny);
      }
      if (frontAt((t[2] + t[5] + t[8]) / 3).covers(t, facing)) gone.push(i);
    }
    if (gone.length && (idx || gone.length === live)) cuts.push({ m, g, at: Uint32Array.from(gone), all: gone.length === live });
  }
  return cuts;
}

export class Collapsed {
  private g: THREE.BufferGeometry; private at: ArrayLike<number>; private was: Uint32Array; private on = false;
  constructor(g: THREE.BufferGeometry, at: ArrayLike<number>) { this.g = g; this.at = at; this.was = new Uint32Array(at.length * 3); }
  set(on: boolean) {
    const ix = this.g.index, I = ix?.array as Uint16Array | Uint32Array | undefined;
    if (on === this.on || !ix || !I?.length) return;
    this.on = on;
    const W = this.was;
    let lo = Infinity, hi = -1;
    for (let k = 0; k < this.at.length; k++) {
      const i = this.at[k], w = k * 3;
      if (on) { W[w] = I[i]; W[w + 1] = I[i + 1]; W[w + 2] = I[i + 2]; I[i + 1] = I[i + 2] = I[i]; }
      else if (I[i] === W[w] && I[i + 1] === W[w] && I[i + 2] === W[w]) { I[i + 1] = W[w + 1]; I[i + 2] = W[w + 2]; }
      else continue;
      if (i < lo) lo = i; if (i > hi) hi = i;
    }
    if (hi < 0) return;
    if (!ix.updateRanges.length) ix.addUpdateRange(lo, hi - lo + 3); else ix.clearUpdateRanges();
    ix.needsUpdate = true;
  }
}

export class Trim {
  private cuts: Cut[];
  private parts: Collapsed[] = [];
  private hidden = new Set<THREE.Object3D>();
  private on = false;
  constructor(cuts: Cut[]) {
    this.cuts = cuts;
    const seen = new Set<THREE.BufferGeometry>();
    for (const c of cuts) if (!c.all && !seen.has(c.g)) { seen.add(c.g); this.parts.push(new Collapsed(c.g, c.at)); }
  }
  set(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    for (const p of this.parts) p.set(on);
    this.hidden.clear();
    if (on) for (const c of this.cuts) if (c.all) this.hidden.add(c.m);
  }
  hides(o: THREE.Object3D) { return this.on && this.hidden.has(o); }
}
