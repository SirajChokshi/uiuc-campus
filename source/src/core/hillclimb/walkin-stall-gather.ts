
import * as THREE from 'three/webgpu';
import { Enclosure, ShellBuilder, type Shell } from '../enclosure.ts';
import type { Enclosed } from '../enclosure-view.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Mat = THREE.MeshPhysicalNodeMaterial;

const MOST = 14000, LEAST = 4e-4, COPIES = 16, SMALLEST = 1.2;
const CHUNK = 9000;

function opaque(o: THREE.Mesh) {
  const m = o.material as Mat, g = o.geometry as THREE.InstancedBufferGeometry;
  if (!m || !g || Array.isArray(m) || g.isInstancedBufferGeometry || (o as THREE.SkinnedMesh).isSkinnedMesh || (o as THREE.BatchedMesh).isBatchedMesh) return false;
  if (m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage || !m.depthWrite || !m.colorWrite || !m.depthTest || !m.visible) return false;
  if (m.blending !== THREE.NormalBlending || m.wireframe || m.alphaMap || m.displacementMap || m.transmission > 0) return false;
  if (m.maskNode || m.opacityNode || m.positionNode || m.vertexNode || m.transmissionNode || m.backdropNode || m.fragmentNode) return false;
  if (g.morphAttributes.position || !g.attributes.position || g.drawRange.start !== 0 || g.drawRange.count < (g.index ?? g.attributes.position).count) return false;
  return (m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial === true && !m.clippingPlanes?.length;
}

function within(o: THREE.Object3D, root: THREE.Object3D) {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) { if (!n.visible) return false; if (n === root) return true; }
  return false;
}

function kth(q: Float32Array, k: number) {
  let lo = 0, hi = q.length - 1;
  while (lo < hi) {
    const v = q[(lo + hi) >> 1];
    let i = lo, j = hi;
    while (i <= j) {
      while (q[i] < v) i++;
      while (q[j] > v) j--;
      if (i <= j) { const s = q[i]; q[i] = q[j]; q[j] = s; i++; j--; }
    }
    if (k <= j) hi = j; else if (k >= i) lo = i; else break;
  }
  return q[k];
}

class Pile {
  t = new Float32Array(9 * 2048); q = new Float32Array(2048); two = new Uint8Array(2048);
  n = 0; floor = LEAST; most: number;
  constructor(most: number) { this.most = most; }

  put(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, q: number, two: number) {
    if (this.n === this.q.length) {
      const t = new Float32Array(this.n * 18), a = new Float32Array(this.n * 2), w = new Uint8Array(this.n * 2);
      t.set(this.t); a.set(this.q); w.set(this.two); this.t = t; this.q = a; this.two = w;
    }
    const i = this.n++, o = i * 9, t = this.t;
    t[o] = ax; t[o + 1] = ay; t[o + 2] = az; t[o + 3] = bx; t[o + 4] = by; t[o + 5] = bz; t[o + 6] = cx; t[o + 7] = cy; t[o + 8] = cz;
    this.q[i] = q; this.two[i] = two;
  }

  trim() {
    if (this.n <= this.most) return;
    const f = kth(this.q.slice(0, this.n), this.n - this.most), { t, q, two } = this;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      if (q[i] < f) continue;
      if (k !== i) { t.copyWithin(k * 9, i * 9, i * 9 + 9); q[k] = q[i]; two[k] = two[i]; }
      k++;
    }
    this.n = k; this.floor = Math.max(this.floor, f);
  }

  build(): Shell {
    this.trim();
    const B = new ShellBuilder(), t = this.t;
    for (let i = 0, o = 0; i < this.n; i++, o += 9) B.add(t[o], t[o + 1], t[o + 2], t[o + 3], t[o + 4], t[o + 5], t[o + 6], t[o + 7], t[o + 8], this.two[i] === 1, LEAST);
    return B.build(this.most);
  }
}

function collect(P: Pile, W: Float32Array, idx: ArrayLike<number> | null, from: number, to: number, flip: boolean, two: number) {
  const floor = P.floor, s = flip ? 2 : 1, r = flip ? 1 : 2;
  for (let i = from; i + 2 < to; i += 3) {
    const a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + s] : i + s) * 3, c = (idx ? idx[i + r] : i + r) * 3;
    const ax = W[a], ay = W[a + 1], az = W[a + 2], bx = W[b], by = W[b + 1], bz = W[b + 2], cx = W[c], cy = W[c + 1], cz = W[c + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = nx * nx + ny * ny + nz * nz;
    if (q >= floor) P.put(ax, ay, az, bx, by, bz, cx, cy, cz, q, two);
  }
}

function scaleOf(a: ArrayLike<number>, normalized: boolean) {
  if (!normalized) return 1;
  return a instanceof Int16Array ? 32767 : a instanceof Uint16Array ? 65535 : a instanceof Int8Array ? 127 : a instanceof Uint8Array ? 255 : 0;
}

export function* gatherFast(root: THREE.Object3D, parts: readonly THREE.Mesh[], most = MOST): Generator<void, Shell> {
  root.updateWorldMatrix(true, true);
  const P = new Pile(most), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  const list = parts.filter((o) => opaque(o) && within(o, root));
  let W = new Float32Array(3 * 4096), owed = 0;
  yield;
  for (const o of list) {
    const g = o.geometry, A = g.attributes.position as Attr, idx = g.index?.array ?? null, im = o as THREE.InstancedMesh;
    const copies = im.isInstancedMesh ? im.count : 1, arr = A.array;
    if (!copies || !arr?.length || (idx && !idx.length)) continue;
    if (im.isInstancedMesh) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      im.getMatrixAt(0, I);
      if (copies > COPIES || g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis() * I.getMaxScaleOnAxis() < SMALLEST) continue;
    }
    const side = (o.material as THREE.Material).side, two = side === THREE.DoubleSide ? 1 : 0, nv = A.count, n = idx ? idx.length : nv;
    const il = A as THREE.InterleavedBufferAttribute, st = il.isInterleavedBufferAttribute ? il.data.stride : A.itemSize, at = il.isInterleavedBufferAttribute ? il.offset : 0, k = scaleOf(arr, A.normalized);
    if (W.length < nv * 3) W = new Float32Array(nv * 3);
    for (let c = 0; c < copies; c++) {
      if (im.isInstancedMesh) { im.getMatrixAt(c, I); M.multiplyMatrices(o.matrixWorld, I); } else M.copy(o.matrixWorld);
      const e = M.elements, flip = (M.determinant() < 0) !== (side === THREE.BackSide);
      for (let v = 0, j = at, i = 0; v < nv; v++, j += st, i += 3) {
        let x: number, y: number, z: number;
        if (k === 1) { x = arr[j]; y = arr[j + 1]; z = arr[j + 2]; }
        else if (k) { x = Math.max(arr[j] / k, -1); y = Math.max(arr[j + 1] / k, -1); z = Math.max(arr[j + 2] / k, -1); }
        else { x = A.getX(v); y = A.getY(v); z = A.getZ(v); }
        W[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; W[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; W[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (v % 20000 === 19999) yield;
      }
      for (let i = 0; i < n; i += CHUNK) {
        collect(P, W, idx, i, Math.min(n, i + CHUNK), flip, two);
        if (P.n > most * 2) P.trim();
        if ((owed += Math.min(CHUNK, n - i)) >= CHUNK) { owed = 0; yield; }
      }
    }
  }
  yield;
  return P.build();
}

type Host = { root: THREE.Object3D | null; key: string; job: Generator<void, Shell> | null; view: Enclosure | null; kept: WeakMap<THREE.Object3D, { key: string; view: Enclosure }[]> };

export function gatherOn(host: Enclosed, root: THREE.Object3D, ms: number) {
  const H = host as unknown as Host;
  if (H.root !== root || !H.job || !(H.kept instanceof WeakMap)) return;
  const end = performance.now() + ms;
  do {
    const r = H.job.next();
    if (r.done) {
      H.job = null; H.view = new Enclosure(r.value);
      H.kept.set(root, [...(H.kept.get(root) ?? []).slice(-3), { key: H.key, view: H.view }]);
      return;
    }
  } while (performance.now() < end);
}
