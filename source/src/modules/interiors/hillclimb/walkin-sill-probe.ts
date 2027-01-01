import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';

export interface Frame { x: number; y: number; z: number; nx: number; nz: number }
export const toWorld = (f: Frame, s: number, y: number, a: number) => ({ x: f.x + f.nx * a - f.nz * s, y: f.y + y, z: f.z + f.nz * a + f.nx * s });
export const toFrame = (f: Frame, x: number, y: number, z: number): [number, number, number] => { const dx = x - f.x, dz = z - f.z; return [dz * f.nx - dx * f.nz, y - f.y, dx * f.nx + dz * f.nz]; };

export const INNER = 0, OUTER = 1, GROUND = 2, GLASS = 4;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export interface Src { mesh: THREE.Mesh; kind: number; from?: number; to?: number; M: THREE.Matrix4 }

export class Soup {
  t = new Float32Array(9 * 2048); k = new Uint8Array(2048); src = new Uint16Array(2048); at = new Uint32Array(2048);
  n = 0; srcs: Src[] = [];
  add(v: ArrayLike<number>, kind: number, src: number, at: number) {
    if (this.n === this.k.length) {
      const grow = <A extends Float32Array | Uint8Array | Uint16Array | Uint32Array>(o: A): A => { const q = new (o.constructor as new (n: number) => A)(o.length * 2); q.set(o); return q; };
      this.t = grow(this.t); this.k = grow(this.k); this.src = grow(this.src); this.at = grow(this.at);
    }
    for (let i = 0; i < 9; i++) this.t[this.n * 9 + i] = v[i];
    this.k[this.n] = kind; this.src[this.n] = src; this.at[this.n++] = at;
  }
}

const L = new THREE.Matrix4();
export function placed(o: THREE.Object3D | null, out = new THREE.Matrix4()): THREE.Matrix4 {
  if (!o) return out.identity();
  placed(o.parent, out);
  return out.multiply(o.matrixAutoUpdate ? L.compose(o.position, o.quaternion, o.scale) : o.matrix);
}

export function plain(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.isBatchedMesh || !m.layers.mask) return false;
  const g = m.geometry as THREE.InstancedBufferGeometry, mat = m.material as THREE.Material;
  if (!g || g.isInstancedBufferGeometry || !mat || Array.isArray(mat) || !mat.visible || mat.colorWrite === false) return false;
  return !!g.attributes.position?.array?.length && (!g.index || !!g.index.array?.length);
}

export type Region = [number, number, number, number, number, number];
export function worldBox(f: Frame, R: Region) {
  const b = new THREE.Box3();
  for (let i = 0; i < 8; i++) { const p = toWorld(f, R[i & 1 ? 3 : 0], R[i & 2 ? 4 : 1], R[i & 4 ? 5 : 2]); b.expandByPoint(new THREE.Vector3(p.x, p.y, p.z)); }
  return b;
}
const B = new THREE.Box3();
const SP = new THREE.Sphere();
export function reaches(m: THREE.Mesh, M: THREE.Matrix4, box: THREE.Box3) {
  const g = m.geometry;
  if (g.boundingBox) return B.copy(g.boundingBox).applyMatrix4(M).intersectsBox(box);
  if (g.boundingSphere) return box.intersectsSphere(SP.copy(g.boundingSphere).applyMatrix4(M));
  if (g.attributes.position.count > 20000) return true;
  g.computeBoundingBox();
  return B.copy(g.boundingBox!).applyMatrix4(M).intersectsBox(box);
}

const MOST = 120000;

function scan(S: Soup, si: number, P: Attr, raw: Float32Array | null, st: number, off: number, ix: ArrayLike<number> | null, e: Float64Array, R: Region, from: number, to: number, kind: number, keep?: (v: Float64Array, i: number) => boolean) {
  const v = V, A0 = e[8], A1 = e[9], A2 = e[10], A3 = e[11], S0 = e[0], S1 = e[1], S2 = e[2], S3 = e[3], lo = R[2], hi = R[5];
  for (let i = from; i + 2 < to; i += 3) {
    const i0 = ix ? ix[i] : i, i1 = ix ? ix[i + 1] : i + 1, i2 = ix ? ix[i + 2] : i + 2;
    if (i0 === i1 || i1 === i2 || i0 === i2) continue;
    if (raw) {
      const p = i0 * st + off, q = i1 * st + off, r = i2 * st + off;
      const a0 = A0 * raw[p] + A1 * raw[p + 1] + A2 * raw[p + 2] + A3;
      if (a0 < lo || a0 > hi) {
        const a1 = A0 * raw[q] + A1 * raw[q + 1] + A2 * raw[q + 2] + A3, a2 = A0 * raw[r] + A1 * raw[r + 1] + A2 * raw[r + 2] + A3;
        if (a0 < lo ? a1 < lo && a2 < lo : a1 > hi && a2 > hi) continue;
      }
      const s0 = S0 * raw[p] + S1 * raw[p + 1] + S2 * raw[p + 2] + S3;
      if (s0 < R[0] || s0 > R[3]) {
        const s1 = S0 * raw[q] + S1 * raw[q + 1] + S2 * raw[q + 2] + S3, s2 = S0 * raw[r] + S1 * raw[r + 1] + S2 * raw[r + 2] + S3;
        if (s0 < R[0] ? s1 < R[0] && s2 < R[0] : s1 > R[3] && s2 > R[3]) continue;
      }
    }
    for (let c = 0; c < 3; c++) {
      const q = c === 0 ? i0 : c === 1 ? i1 : i2;
      let x: number, y: number, z: number;
      if (raw) { const k = q * st + off; x = raw[k]; y = raw[k + 1]; z = raw[k + 2]; } else { x = P.getX(q); y = P.getY(q); z = P.getZ(q); }
      v[c * 3] = S0 * x + S1 * y + S2 * z + S3; v[c * 3 + 1] = e[4] * x + e[5] * y + e[6] * z + e[7]; v[c * 3 + 2] = A0 * x + A1 * y + A2 * z + A3;
    }
    if ((v[2] < lo && v[5] < lo && v[8] < lo) || (v[2] > hi && v[5] > hi && v[8] > hi)) continue;
    if ((v[0] < R[0] && v[3] < R[0] && v[6] < R[0]) || (v[0] > R[3] && v[3] > R[3] && v[6] > R[3])) continue;
    if ((v[1] < R[1] && v[4] < R[1] && v[7] < R[1]) || (v[1] > R[4] && v[4] > R[4] && v[7] > R[4])) continue;
    if (keep && !keep(v, i)) continue;
    if (S.n >= MOST) return;
    S.add(v, kind, si, i);
  }
}
const V = new Float64Array(9);

export function* gather(S: Soup, list: Src[], f: Frame, R: Region, keep?: (src: Src) => ((v: Float64Array, i: number) => boolean) | undefined): Steps {
  let work = 0;
  for (const s of list) {
    const g = s.mesh.geometry, P = g.attributes.position as Attr, ix = g.index?.array ?? null, m = s.M.elements;
    if (!P?.array?.length || (g.index && !ix?.length)) continue;
    const il = P as THREE.InterleavedBufferAttribute, raw = P.array instanceof Float32Array && !P.normalized ? P.array : null;
    const st = il.isInterleavedBufferAttribute ? il.data.stride : P.itemSize, off = il.isInterleavedBufferAttribute ? il.offset : 0;
    const ox = m[12] - f.x, oy = m[13] - f.y, oz = m[14] - f.z;
    const row = (ux: number, uz: number) => [m[0] * ux + m[2] * uz, m[4] * ux + m[6] * uz, m[8] * ux + m[10] * uz, ox * ux + oz * uz];
    const e = Float64Array.from([...row(-f.nz, f.nx), m[1], m[5], m[9], oy, ...row(f.nx, f.nz)]);
    const n = ix ? ix.length : P.count, from = s.from ?? g.drawRange.start, to = s.to ?? Math.min(n, g.drawRange.start + g.drawRange.count);
    const si = S.srcs.push(s) - 1, k = keep?.(s);
    for (let i = from; i < to; i += 60000) {
      scan(S, si, P, raw, st, off, ix, e, R, i, Math.min(to, i + 60000), s.kind, k);
      if ((work += Math.min(60000, to - i)) > 90000) { work = 0; yield; }
    }
  }
}

export class Depths {
  readonly ax: number; readonly u: number; readonly v: number;
  readonly u0: number; readonly v0: number; readonly cu: number; readonly cv: number; readonly w: number; readonly h: number;
  readonly d: Float32Array; readonly tri: Int32Array;
  constructor(ax: number, u: number, v: number, u0: number, u1: number, v0: number, v1: number, cu: number, cv = cu) {
    this.ax = ax; this.u = u; this.v = v; this.u0 = u0; this.v0 = v0;
    this.w = Math.max(1, Math.round((u1 - u0) / cu)); this.h = Math.max(1, Math.round((v1 - v0) / cv));
    this.cu = (u1 - u0) / this.w; this.cv = (v1 - v0) / this.h;
    this.d = new Float32Array(this.w * this.h).fill(NaN); this.tri = new Int32Array(this.w * this.h).fill(-1);
  }
  uAt(i: number) { return this.u0 + (i + 0.5) * this.cu; }
  vAt(j: number) { return this.v0 + (j + 0.5) * this.cv; }
  col(x: number) { return Math.max(0, Math.min(this.w - 1, Math.floor((x - this.u0) / this.cu))); }
  row(y: number) { return Math.max(0, Math.min(this.h - 1, Math.floor((y - this.v0) / this.cv))); }
  cell(x: number, y: number) { return this.row(y) * this.w + this.col(x); }
  get(x: number, y: number) { return this.d[this.cell(x, y)]; }

  paint(S: Soup, dir: number, lo: number, hi: number, take: (k: number) => boolean = () => true, steep = 0) {
    const T = S.t, { ax, u, v, w, h, cu, cv, u0, v0, d } = this;
    for (let t = 0; t < S.n; t++) {
      if (!take(S.k[t])) continue;
      const o = t * 9, a0 = T[o + ax], a1 = T[o + 3 + ax], a2 = T[o + 6 + ax];
      if ((a0 < lo && a1 < lo && a2 < lo) || (a0 > hi && a1 > hi && a2 > hi)) continue;
      const x0 = (T[o + u] - u0) / cu - 0.5, y0 = (T[o + v] - v0) / cv - 0.5, x1 = (T[o + 3 + u] - u0) / cu - 0.5, y1 = (T[o + 3 + v] - v0) / cv - 0.5, x2 = (T[o + 6 + u] - u0) / cu - 0.5, y2 = (T[o + 6 + v] - v0) / cv - 0.5;
      const i0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), i1 = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2)));
      if (i0 > i1) continue;
      const j0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2))), j1 = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2)));
      if (j0 > j1) continue;
      const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(det) < 1e-9) continue;
      if (steep) {
        const e1x = T[o + 3] - T[o], e1y = T[o + 4] - T[o + 1], e1z = T[o + 5] - T[o + 2], e2x = T[o + 6] - T[o], e2y = T[o + 7] - T[o + 1], e2z = T[o + 8] - T[o + 2];
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, n = ax === 0 ? nx : ax === 1 ? ny : nz;
        if (Math.abs(n) < steep * Math.hypot(nx, ny, nz)) continue;
      }
      const inv = 1 / det;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const p = ((i - x0) * (y2 - y0) - (x2 - x0) * (j - y0)) * inv, q = ((x1 - x0) * (j - y0) - (i - x0) * (y1 - y0)) * inv;
        if (p < -1e-5 || q < -1e-5 || p + q > 1 + 1e-5) continue;
        const a = a0 + p * (a1 - a0) + q * (a2 - a0);
        if (a < lo || a > hi) continue;
        const c = j * w + i, was = d[c];
        if (was === was && (dir > 0 ? a <= was : a >= was)) continue;
        d[c] = a; this.tri[c] = t;
      }
    }
    return this;
  }
}

export const has = (v: number) => v === v;
export const median = (l: number[], q = 0.5) => { const s = l.filter(has).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN; };
