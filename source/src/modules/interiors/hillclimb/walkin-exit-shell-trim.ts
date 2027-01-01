
import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import type { Found, View } from './walkin-exit-shell.ts';
import { alongOf, asideOf, readable, type Axes } from './walkin-portal-scan.ts';
import { Front, outdoor, ringIn, type Cut, type Span } from './walkin-portal-trim.ts';

const CELL = 0.5, SIDE = 16, DEEP = 40, LOW = -8, HIGH = 32;
const NS = (2 * SIDE) / CELL, NA = DEEP / CELL, NY = (HIGH - LOW) / CELL;
const BATCH = 3000, BLOCK = 2;

export class Filled {
  private bits = new Uint8Array(NS * NA * NY);
  private f: Axes; private from: number;
  constructor(f: Axes, from: number) { this.f = f; this.from = from; }

  private cell(a: number, s: number, y: number) {
    const i = Math.floor((a - this.from) / CELL), j = Math.floor((s + SIDE) / CELL), k = Math.floor((y - LOW) / CELL);
    return i < 0 || j < 0 || k < 0 || i >= NA || j >= NS || k >= NY ? -1 : (k * NA + i) * NS + j;
  }

  mark(t: ArrayLike<number>) {
    const len = Math.max(Math.hypot(t[3] - t[0], t[4] - t[1], t[5] - t[2]), Math.hypot(t[6] - t[0], t[7] - t[1], t[8] - t[2]), Math.hypot(t[6] - t[3], t[7] - t[4], t[8] - t[5]));
    if (len < CELL) { const c = this.cell((t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3); if (c >= 0) this.bits[c] = 1; return; }
    const n = Math.min(80, Math.ceil(len / (CELL * 0.8)));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
      const u = i / n, v = j / n, c = this.cell(t[0] + (t[3] - t[0]) * u + (t[6] - t[0]) * v, t[1] + (t[4] - t[1]) * u + (t[7] - t[1]) * v, t[2] + (t[5] - t[2]) * u + (t[8] - t[2]) * v);
      if (c >= 0) this.bits[c] = 1;
    }
  }

  has(a: number, s: number, y: number) {
    for (let k = -1; k <= 1; k++) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = this.cell(Math.max(this.from, a + i * CELL), s + j * CELL, y + k * CELL);
      if (c >= 0 && this.bits[c]) return true;
    }
    return false;
  }

  static *of(G: View, found: readonly Found[]): Steps<Filled> {
    const F = new Filled(G.f, G.from), f = G.f, t = new Float64Array(9), v = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4(), B = new THREE.Box3();
    let work = 0;
    const put = (P: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, e: number[], o: number) => {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), wx = e[0] * x + e[4] * y + e[8] * z + e[12], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      t[o] = alongOf(f, wx, wz); t[o + 1] = asideOf(f, wx, wz); t[o + 2] = e[1] * x + e[5] * y + e[9] * z + e[13] - f.y;
    };
    const off = () => (t[0] > G.from + DEEP && t[3] > G.from + DEEP && t[6] > G.from + DEEP) || (t[1] > SIDE && t[4] > SIDE && t[7] > SIDE) || (t[1] < -SIDE && t[4] < -SIDE && t[7] < -SIDE);
    for (const q of found) {
      const g = q.src.geometry, P = g.attributes.position, e = q.M.elements;
      const A = P as THREE.BufferAttribute & { data?: THREE.InterleavedBuffer; offset?: number }, raw = A.array instanceof Float32Array && !A.normalized ? A.array : null, st = A.data ? A.data.stride : A.itemSize, o0 = A.data ? A.offset! : 0;
      const ox = e[12] - f.x, oy = e[13] - f.y, oz = e[14] - f.z;
      const A0 = e[0] * f.nx + e[2] * f.nz, A1 = e[4] * f.nx + e[6] * f.nz, A2 = e[8] * f.nx + e[10] * f.nz, A3 = ox * f.nx + oz * f.nz;
      const S0 = e[2] * f.nx - e[0] * f.nz, S1 = e[6] * f.nx - e[4] * f.nz, S2 = e[10] * f.nx - e[8] * f.nz, S3 = oz * f.nx - ox * f.nz;
      if (q.idx) for (let i = 0; i < q.idx.length; i += 3) {
        if (++work > BATCH) { work = 0; yield; }
        if (raw) for (let k = 0; k < 3; k++) { const j = q.idx[i + k] * st + o0, x = raw[j], y = raw[j + 1], z = raw[j + 2]; t[k * 3] = A0 * x + A1 * y + A2 * z + A3; t[k * 3 + 1] = S0 * x + S1 * y + S2 * z + S3; t[k * 3 + 2] = e[1] * x + e[5] * y + e[9] * z + oy; }
        else { put(P, q.idx[i], e, 0); put(P, q.idx[i + 1], e, 3); put(P, q.idx[i + 2], e, 6); }
        if (!off()) F.mark(t);
      } else if (q.cut) for (let i = 0; i < q.cut.src.length; i += 9) {
        for (let k = 0; k < 3; k++) {
          let a = 0, s = 0, y = 0;
          for (let c = 0; c < 3; c++) { const w = q.cut.w[i + k * 3 + c]; if (!w) continue; put(P, q.cut.src[i + c], e, 0); a += t[0] * w; s += t[1] * w; y += t[2] * w; }
          U[k * 3] = a; U[k * 3 + 1] = s; U[k * 3 + 2] = y;
        }
        F.mark(U);
      } else if (q.copies) for (const c of q.copies) {
        (q.src as THREE.InstancedMesh).getMatrixAt(c, I); B.copy(g.boundingBox!).applyMatrix4(M.multiplyMatrices(q.M, I)).getCenter(v);
        const k = F.cell(alongOf(f, v.x, v.z), asideOf(f, v.x, v.z), v.y - f.y);
        if (k >= 0) F.bits[k] = 1;
      }
    }
    return F;
  }
}
const U = new Float64Array(9);

export interface Storey { y: number; rings: (readonly (readonly number[])[])[]; spans: Span[] }

export function* replaced(meshes: readonly THREE.Mesh[], f: Axes, door: number, storeys: readonly Storey[], fill: () => Steps<Filled>, whole: (m: THREE.Mesh) => THREE.BufferGeometry = (m) => m.geometry): Steps<Cut[]> {
  if (!storeys.length) return [];
  const fronts = [...storeys].sort((a, b) => a.y - b.y).map((l) => ({ y: l.y - f.y - 0.3, front: new Front(l.rings.map((r) => ringIn(f, r)), l.spans, door) }));
  const frontAt = (y: number) => { let q = fronts[0]; for (const p of fronts) if (y >= p.y) q = p; return q.front; };
  const cuts = yield* outdoor(meshes.filter(readable), f, frontAt, fronts[0].front.from, whole), out: Cut[] = [];
  if (!cuts.length) return out;
  const filled = yield* fill();
  const t = new Float64Array(9), v = new THREE.Vector3();
  let work = 0;
  const votes = new Map<number, number>(), seen: { c: Cut; list: Uint32Array; at: Int32Array }[] = [];
  const block = (a: number, s: number, y: number) => (Math.floor(a / BLOCK) + 64) * 65536 + (Math.floor(s / BLOCK) + 128) * 256 + Math.floor(y / BLOCK) + 64;
  for (const c of cuts) {
    const g = c.g, P = g.attributes.position, idx = g.index?.array;
    if (!idx || (c.m as THREE.InstancedMesh).isInstancedMesh) continue;
    const M = c.m.matrixWorld, list = c.at.length ? c.at : Uint32Array.from({ length: Math.floor(idx.length / 3) }, (_, i) => i * 3), at = new Int32Array(list.length);
    for (let q = 0; q < list.length; q++) {
      if (++work > BATCH) { work = 0; yield; }
      const i = list[q];
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(P, idx[i + k]).applyMatrix4(M); t[k * 3] = alongOf(f, v.x, v.z); t[k * 3 + 1] = asideOf(f, v.x, v.z); t[k * 3 + 2] = v.y - f.y; }
      const a = (t[0] + t[3] + t[6]) / 3, s = (t[1] + t[4] + t[7]) / 3, y = (t[2] + t[5] + t[8]) / 3;
      let n = filled.has(a, s, y) ? 2 : 0;
      for (let k = 0; k < 9; k += 3) if (filled.has(a + (t[k] - a) * 0.6, s + (t[k + 1] - s) * 0.6, y + (t[k + 2] - y) * 0.6)) n++;
      const b = (at[q] = block(a, s, y));
      votes.set(b, (votes.get(b) ?? 0) + (n >= 3 ? 1 : -1));
    }
    seen.push({ c, list, at });
  }
  for (const { c, list, at } of seen) {
    const keep = list.filter((_, q) => votes.get(at[q])! > 0);
    if (keep.length) out.push({ m: c.m, g: c.g, at: keep, all: false });
  }
  return out;
}
