
import * as THREE from 'three/webgpu';

export interface Axes { x: number; y: number; z: number; nx: number; nz: number }
export const alongOf = (f: Axes, x: number, z: number) => (x - f.x) * f.nx + (z - f.z) * f.nz;
export const asideOf = (f: Axes, x: number, z: number) => (z - f.z) * f.nx - (x - f.x) * f.nz;
export const worldOf = (f: Axes, a: number, s: number, y: number) => ({ x: f.x + f.nx * a - f.nz * s, y: f.y + y, z: f.z + f.nz * a + f.nx * s });

export const SOLID = 0, CLEAR = 1, PANE = 2, HUNG = 3;
export type Kind = typeof SOLID | typeof CLEAR | typeof PANE | typeof HUNG;

export class Soup {
  t = new Float32Array(9 * 1024); kind = new Uint8Array(1024); face = new Int8Array(1024); src = new Uint16Array(1024); at = new Uint32Array(1024);
  n = 0;
  meshes: THREE.Mesh[] = [];
  add(v: ArrayLike<number>, kind: Kind, face: number, src = 0, at = 0) {
    if (this.n === this.kind.length) {
      const grow = <A extends Float32Array | Uint8Array | Int8Array | Uint16Array | Uint32Array>(o: A): A => { const q = new (o.constructor as new (n: number) => A)(o.length * 2); q.set(o); return q; };
      this.t = grow(this.t); this.kind = grow(this.kind); this.face = grow(this.face); this.src = grow(this.src); this.at = grow(this.at);
    }
    this.t.set(v, this.n * 9);
    this.kind[this.n] = kind; this.face[this.n] = face; this.src[this.n] = src; this.at[this.n] = at;
    this.n++;
  }
}

export interface Region { a0: number; a1: number; s0: number; s1: number; y0: number; y1: number }

const M = new THREE.Matrix4(), I = new THREE.Matrix4(), B = new THREE.Box3();
const tri = new Float32Array(9), W = new THREE.Matrix4(), L = new THREE.Matrix4();

function placed(o: THREE.Object3D | null, out: THREE.Matrix4): THREE.Matrix4 {
  if (!o) return out.identity();
  placed(o.parent, out);
  return out.multiply(o.matrixAutoUpdate ? L.compose(o.position, o.quaternion, o.scale) : o.matrix);
}

export function readable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry | undefined;
  if (!m.isMesh || !g || (m as THREE.SkinnedMesh).isSkinnedMesh || (m as THREE.BatchedMesh).isBatchedMesh || Array.isArray(m.material) || !m.material) return false;
  if (g.isInstancedBufferGeometry && !(g.instanceCount > 0)) return false;
  const mat = m.material as THREE.MeshStandardNodeMaterial;
  return mat.visible && mat.colorWrite !== false && !!g.attributes.position;
}

export function* gather(meshes: readonly THREE.Mesh[], f: Axes, R: Region, kindOf: (m: THREE.Mesh) => Kind | null, soup = new Soup(), ranges?: Map<THREE.Mesh, [number, number]>): Generator<void, Soup> {
  const world = new THREE.Box3();
  for (const a of [R.a0, R.a1]) for (const s of [R.s0, R.s1]) for (const y of [R.y0, R.y1]) { const p = worldOf(f, a, s, y); world.expandByPoint(new THREE.Vector3(p.x, p.y, p.z)); }
  let work = 0;
  for (const m of meshes) {
    const kind = kindOf(m);
    if (kind === null) continue;
    const g = m.geometry, P = g.attributes.position as THREE.BufferAttribute | THREE.InterleavedBufferAttribute, im = m as THREE.InstancedMesh;
    if (!g.boundingBox) { if (!P.array?.length) continue; g.computeBoundingBox(); }
    const copies = im.isInstancedMesh ? im.count : 1;
    placed(m, W);
    if (im.isInstancedMesh) {
      if (!im.boundingBox) im.computeBoundingBox();
      if (!B.copy(im.boundingBox!).applyMatrix4(W).intersectsBox(world)) continue;
    } else if (!B.copy(g.boundingBox!).applyMatrix4(W).intersectsBox(world)) continue;
    const arr = P.array, idx = g.index ? g.index.array : null;
    if (!arr?.length || (g.index && !idx?.length)) continue;
    const il = (P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
    const fast = arr instanceof Float32Array && !P.normalized, st = il ? (P as THREE.InterleavedBufferAttribute).data.stride : P.itemSize, off = il ? (P as THREE.InterleavedBufferAttribute).offset : 0;
    const span = ranges?.get(m), from = span ? span[0] : g.drawRange.start, to = span ? span[1] : Math.min(idx ? idx.length : P.count, from + g.drawRange.count);
    const side = (m.material as THREE.Material).side, src = soup.meshes.push(m) - 1;
    for (let c = 0; c < copies; c++) {
      if (im.isInstancedMesh) {
        im.getMatrixAt(c, I); M.multiplyMatrices(W, I);
        if (!B.copy(g.boundingBox!).applyMatrix4(M).intersectsBox(world)) continue;
      } else M.copy(W);
      const e = M.elements, flip = (M.determinant() < 0) !== (side === THREE.BackSide);
      const ox = e[12] - f.x, oy = e[13] - f.y, oz = e[14] - f.z;
      const A0 = e[0] * f.nx + e[2] * f.nz, A1 = e[4] * f.nx + e[6] * f.nz, A2 = e[8] * f.nx + e[10] * f.nz, A3 = ox * f.nx + oz * f.nz;
      const S0 = e[2] * f.nx - e[0] * f.nz, S1 = e[6] * f.nx - e[4] * f.nz, S2 = e[10] * f.nx - e[8] * f.nz, S3 = oz * f.nx - ox * f.nz;
      const Y0 = e[1], Y1 = e[5], Y2 = e[9];
      for (let i = from; i + 2 < to; i += 3) {
        if (++work > 12000) { work = 0; yield; }
        const i0 = idx ? idx[i] : i, i1 = idx ? idx[i + 1] : i + 1, i2 = idx ? idx[i + 2] : i + 2;
        if (i0 === i1 || i1 === i2) continue;
        let x: number, y: number, z: number;
        if (fast) { const k = i0 * st + off; x = arr[k]; y = arr[k + 1]; z = arr[k + 2]; } else { x = P.getX(i0); y = P.getY(i0); z = P.getZ(i0); }
        const a0 = A0 * x + A1 * y + A2 * z + A3, s0 = S0 * x + S1 * y + S2 * z + S3, y0 = Y0 * x + Y1 * y + Y2 * z + oy;
        if (fast) { const k = i1 * st + off; x = arr[k]; y = arr[k + 1]; z = arr[k + 2]; } else { x = P.getX(i1); y = P.getY(i1); z = P.getZ(i1); }
        const a1 = A0 * x + A1 * y + A2 * z + A3, s1 = S0 * x + S1 * y + S2 * z + S3, y1 = Y0 * x + Y1 * y + Y2 * z + oy;
        if (fast) { const k = i2 * st + off; x = arr[k]; y = arr[k + 1]; z = arr[k + 2]; } else { x = P.getX(i2); y = P.getY(i2); z = P.getZ(i2); }
        const a2 = A0 * x + A1 * y + A2 * z + A3, s2 = S0 * x + S1 * y + S2 * z + S3, y2 = Y0 * x + Y1 * y + Y2 * z + oy;
        if ((a0 < R.a0 && a1 < R.a0 && a2 < R.a0) || (a0 > R.a1 && a1 > R.a1 && a2 > R.a1)) continue;
        if ((s0 < R.s0 && s1 < R.s0 && s2 < R.s0) || (s0 > R.s1 && s1 > R.s1 && s2 > R.s1)) continue;
        if ((y0 < R.y0 && y1 < R.y0 && y2 < R.y0) || (y0 > R.y1 && y1 > R.y1 && y2 > R.y1)) continue;
        const ux = s1 - s0, uy = y1 - y0, vx = s2 - s0, vy = y2 - y0;
        const w = -(ux * vy - uy * vx);
        const face = side === THREE.DoubleSide ? 0 : (w > 0) !== flip ? 1 : -1;
        tri[0] = a0; tri[1] = s0; tri[2] = y0; tri[3] = a1; tri[4] = s1; tri[5] = y1; tri[6] = a2; tri[7] = s2; tri[8] = y2;
        soup.add(tri, kind, face, src, i);
      }
    }
  }
  return soup;
}

export class Picture {
  readonly w: number; readonly h: number; readonly cell: number; readonly s0: number; readonly y0: number;
  readonly d: Float32Array; readonly k: Uint8Array;
  constructor(s0: number, s1: number, y0: number, y1: number, cell: number) {
    this.s0 = s0; this.y0 = y0; this.cell = cell;
    this.w = Math.max(1, Math.ceil((s1 - s0) / cell)); this.h = Math.max(1, Math.ceil((y1 - y0) / cell));
    this.d = new Float32Array(this.w * this.h).fill(NaN); this.k = new Uint8Array(this.w * this.h);
  }
  col(s: number) { return Math.max(0, Math.min(this.w - 1, Math.floor((s - this.s0) / this.cell))); }
  row(y: number) { return Math.max(0, Math.min(this.h - 1, Math.floor((y - this.y0) / this.cell))); }
  sAt(i: number) { return this.s0 + (i + 0.5) * this.cell; }
  yAt(j: number) { return this.y0 + (j + 0.5) * this.cell; }
  get(s: number, y: number) { return this.d[this.row(y) * this.w + this.col(s)]; }
  each(s0: number, s1: number, y0: number, y1: number, f: (c: number, i: number, j: number) => void) {
    const i0 = Math.max(0, Math.ceil((s0 - this.s0) / this.cell - 0.5)), i1 = Math.min(this.w - 1, Math.floor((s1 - this.s0) / this.cell - 0.5));
    const j0 = Math.max(0, Math.ceil((y0 - this.y0) / this.cell - 0.5)), j1 = Math.min(this.h - 1, Math.floor((y1 - this.y0) / this.cell - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * this.w + i, i, j);
  }
}

export function paint(pic: Picture, soup: Soup, dir: 1 | -1, lo: number, hi: number, take: (kind: number, t: number) => boolean = () => true) {
  const T = soup.t, { w, h, cell, s0, y0, d } = pic;
  for (let t = 0; t < soup.n; t++) {
    if (soup.face[t] === -dir || !take(soup.kind[t], t)) continue;
    const o = t * 9, a0 = T[o], a1 = T[o + 3], a2 = T[o + 6];
    if ((a0 < lo && a1 < lo && a2 < lo) || (a0 > hi && a1 > hi && a2 > hi)) continue;
    const x0 = (T[o + 1] - s0) / cell - 0.5, v0 = (T[o + 2] - y0) / cell - 0.5, x1 = (T[o + 4] - s0) / cell - 0.5, v1 = (T[o + 5] - y0) / cell - 0.5, x2 = (T[o + 7] - s0) / cell - 0.5, v2 = (T[o + 8] - y0) / cell - 0.5;
    const i0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), i1 = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2)));
    if (i0 > i1) continue;
    const j0 = Math.max(0, Math.ceil(Math.min(v0, v1, v2))), j1 = Math.min(h - 1, Math.floor(Math.max(v0, v1, v2)));
    if (j0 > j1) continue;
    const det = (x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0);
    if (Math.abs(det) < 1e-9) continue;
    const inv = 1 / det;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = ((i - x0) * (v2 - v0) - (x2 - x0) * (j - v0)) * inv, v = ((x1 - x0) * (j - v0) - (i - x0) * (v1 - v0)) * inv;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const a = a0 + u * (a1 - a0) + v * (a2 - a0);
      if (a < lo || a > hi) continue;
      const c = j * w + i, was = d[c];
      if (was === was && (dir > 0 ? a <= was : a >= was)) continue;
      d[c] = a; pic.k[c] = soup.kind[t];
    }
  }
  return pic;
}

export const median = (v: number[], q = 0.5) => { if (!v.length) return NaN; v.sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor(v.length * q))]; };
