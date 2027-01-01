import * as THREE from 'three/webgpu';
import type { Patch, Shell } from '../core/enclosure.ts';
import type { Any } from './api.ts';



export const LEAST = 0.002;
export const MOST = 200000;
const COPIES = 16, SMALLEST = 1.2;
const CHUNK = 12000;

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
interface Piece { mesh: THREE.Mesh; g: THREE.BufferGeometry | null; v: number; t: Float32Array; two: boolean; chain: THREE.Object3D[]; at: Float32Array }
const NONE = new Float32Array(0);
const stamp = (g: THREE.BufferGeometry) => g.index?.version ?? 0;

const proto = THREE.Object3D.prototype;

const known = new WeakMap<object, boolean>();
function cellHook(f: Any, member: string) {
  if (typeof f !== 'function') return false;
  let k = known.get(f);
  if (k === undefined) { const t = Function.prototype.toString.call(f); known.set(f, (k = t.includes('_cells') && t.includes(member))); }
  return k;
}

function still(o: Any) {
  if (o.onBeforeRender === proto.onBeforeRender) return true;
  const c = o._cells;
  if (!c || c.o !== o || !cellHook(o.onBeforeRender, 'armed') || !cellHook(o.onAfterRender, 'restore')) return false;
  whole(o);
  return true;
}

function whole(o: Any) { const c = o._cells; if (c?.was && typeof c.restore === 'function') c.restore(); }

export function solid(o: Any): boolean {
  const m = o.material, g = o.geometry;
  if (!m || Array.isArray(m) || !g || g.isInstancedBufferGeometry || o.isSkinnedMesh || o.isBatchedMesh) return false;
  if (m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage || !m.depthWrite || !m.colorWrite || !m.depthTest || !m.visible) return false;
  if (m.blending !== THREE.NormalBlending || m.wireframe || m.alphaMap || m.displacementMap || m.transmission > 0) return false;
  if (m.maskNode || m.opacityNode || m.alphaTestNode || m.positionNode || m.vertexNode || m.depthNode || m.transmissionNode || m.backdropNode || m.fragmentNode) return false;
  if (m.userData?.flame || o.userData?.noOcclude || m.clippingPlanes?.length) return false;
  if (!o.isInstancedMesh && (!still(o) || o.count !== 1)) return false;
  if (g.morphAttributes.position || !g.attributes.position || g.drawRange.start !== 0 || g.drawRange.count < (g.index ?? g.attributes.position).count) return false;
  return m.isMeshStandardMaterial === true;
}

function chainOf(o: THREE.Object3D, root: THREE.Object3D) {
  const c: THREE.Object3D[] = [];
  for (let n: THREE.Object3D | null = o; n; n = n.parent) { c.push(n); if (n === root) return c; }
  return null;
}
const shown = (c: THREE.Object3D[]) => { for (let j = 0; j < c.length; j++) if (!c[j].visible || (j + 1 < c.length && c[j].parent !== c[j + 1])) return false; return true; };

const scaleOf = (a: ArrayLike<number>, normalized: boolean) => (!normalized ? 1 : a instanceof Int16Array ? 32767 : a instanceof Uint16Array ? 65535 : a instanceof Int8Array ? 127 : a instanceof Uint8Array ? 255 : 0);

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

class Scratch { W = new Float32Array(3 * 4096); T = new Float32Array(9 * 4096); Q = new Float32Array(4096); n = 0 }

function place(W: Float32Array, A: Attr, arr: ArrayLike<number>, e: number[]) {
  const il = A as THREE.InterleavedBufferAttribute, st = il.isInterleavedBufferAttribute ? il.data.stride : A.itemSize, at = il.isInterleavedBufferAttribute ? il.offset : 0, k = scaleOf(arr, A.normalized), nv = A.count;
  for (let v = 0, j = at, i = 0; v < nv; v++, j += st, i += 3) {
    let x: number, y: number, z: number;
    if (k === 1) { x = arr[j]; y = arr[j + 1]; z = arr[j + 2]; }
    else if (k) { x = Math.max(arr[j] / k, -1); y = Math.max(arr[j + 1] / k, -1); z = Math.max(arr[j + 2] / k, -1); }
    else { x = A.getX(v); y = A.getY(v); z = A.getZ(v); }
    W[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; W[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; W[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
}

function collect(S: Scratch, idx: ArrayLike<number> | null, from: number, to: number, flip: boolean, floor: number) {
  const W = S.W, s = flip ? 2 : 1, r = flip ? 1 : 2, need = S.n + Math.ceil((to - from) / 3);
  if (need > S.Q.length) { const m = Math.max(need, S.Q.length * 2), t2 = new Float32Array(m * 9), q2 = new Float32Array(m); t2.set(S.T); q2.set(S.Q); S.T = t2; S.Q = q2; }
  const T = S.T, Q = S.Q;
  let w = S.n;
  for (let i = from; i + 2 < to; i += 3) {
    const a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + s] : i + s) * 3, c = (idx ? idx[i + r] : i + r) * 3;
    const ax = W[a], ay = W[a + 1], az = W[a + 2], bx = W[b], by = W[b + 1], bz = W[b + 2], cx = W[c], cy = W[c + 1], cz = W[c + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = nx * nx + ny * ny + nz * nz;
    if (q >= floor) {
      const o = w * 9;
      T[o] = ax; T[o + 1] = ay; T[o + 2] = az; T[o + 3] = bx; T[o + 4] = by; T[o + 5] = bz; T[o + 6] = cx; T[o + 7] = cy; T[o + 8] = cz;
      Q[w++] = q;
    }
  }
  S.n = w;
}

const M4 = new THREE.Matrix4(), I4 = new THREE.Matrix4();

function* read(S: Scratch, o: THREE.Mesh, g: THREE.BufferGeometry, floor: number): Generator<void, number> {
  S.n = 0;
  const A = g.attributes.position as Attr, idx = g.index?.array ?? null, im = o as THREE.InstancedMesh, arr = A?.array;
  const copies = im.isInstancedMesh ? im.count : 1;
  if (!copies || !arr?.length || (idx && !idx.length)) return 0;
  if (im.isInstancedMesh) {
    if (!g.boundingSphere) g.computeBoundingSphere();
    im.getMatrixAt(0, I4);
    if (copies > COPIES || g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis() * I4.getMaxScaleOnAxis() < SMALLEST) return 0;
  }
  const side = (o.material as THREE.Material).side, n = idx ? idx.length : A.count;
  if (S.W.length < A.count * 3) S.W = new Float32Array(A.count * 3);
  for (let c = 0; c < copies; c++) {
    if (im.isInstancedMesh) { im.getMatrixAt(c, I4); M4.multiplyMatrices(o.matrixWorld, I4); } else M4.copy(o.matrixWorld);
    const flip = (M4.determinant() < 0) !== (side === THREE.BackSide);
    place(S.W, A, arr, M4.elements);
    for (let i = 0; i < n; i += CHUNK) { collect(S, idx, i, Math.min(n, i + CHUNK), flip, floor); if (i + CHUNK < n) yield; }
  }
  return S.n;
}

const run = <V>(g: Generator<void, V>): V => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

function shellOf(list: { t: Float32Array; two: boolean }[], box: Float64Array, own = false): Shell {
  const patches: Patch[] = [];
  let tris = 0;
  for (const two of [false, true]) {
    let n = 0;
    for (const p of list) if (p.two === two) n += p.t.length;
    if (!n) continue;
    const t = new Float32Array(n);
    let o = 0;
    for (const p of list) if (p.two === two) {
      t.set(p.t, o);
      if (own && p.t.length) p.t = t.subarray(o, o + p.t.length);
      o += p.t.length;
    }
    patches.push({ t, box, two }); tris += n / 9;
  }
  return { patches, box, tris, tight: true };
}

export class Gathered {
  readonly shell: Shell;
  private pieces: Piece[];
  private floor: number;
  private now: Shell;
  private sig: (THREE.BufferGeometry | null)[];
  private vs: number[];
  private cut = new WeakMap<THREE.BufferGeometry, { v: number; t: Float32Array }>();
  private turn = 0;
  moved = false;

  constructor(pieces: Piece[], floor: number, box: Float64Array) {
    this.pieces = pieces; this.floor = floor;
    this.shell = this.now = shellOf(pieces, box, true);
    this.sig = pieces.map((p) => p.g); this.vs = pieces.map((p) => p.v);
  }

  rest() {
    if (this.now === this.shell) return;
    this.now = this.shell;
    this.sig = this.pieces.map((p) => p.g); this.vs = this.pieces.map((p) => p.v);
    this.cut = new WeakMap();
  }

  current(): Shell {
    const P = this.pieces;
    let changed = false;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if ((p.mesh as Any)._cells?.was) whole(p.mesh);
      const g = shown(p.chain) ? p.mesh.geometry : null, v = g ? stamp(g) : 0;
      if (g !== this.sig[i] || v !== this.vs[i]) { this.sig[i] = g; this.vs[i] = v; changed = true; }
    }
    for (let i = 0; i < Math.min(8, P.length); i++) {
      const p = P[(this.turn = (this.turn + 1) % P.length)], e = p.mesh.matrixWorld.elements;
      if (p.g && Math.abs(e[12] - p.at[0]) + Math.abs(e[13] - p.at[1]) + Math.abs(e[14] - p.at[2]) + Math.abs(e[0] - p.at[3]) > 1e-2) this.moved = true;
    }
    if (changed) {
      const same = (p: Piece, i: number) => this.sig[i] === p.g && this.vs[i] === p.v;
      if (P.every(same)) this.now = this.shell;
      else this.now = shellOf(P.flatMap((p, i) => {
        if (same(p, i)) return [p];
        const g = this.sig[i], v = this.vs[i];
        if (!g || !solid(p.mesh)) return [];
        let c = this.cut.get(g);
        if (!c || c.v !== v) { p.mesh.updateWorldMatrix(true, false); const S = new Scratch(), n = run(read(S, p.mesh, g, this.floor)); this.cut.set(g, (c = { v, t: S.T.slice(0, n * 9) })); }
        return [{ t: c.t, two: p.two }];
      }), this.shell.box);
    }
    return this.now;
  }
}

 
export function* gather(root: THREE.Object3D, parts: readonly THREE.Mesh[], least = LEAST, most = MOST, levels: readonly THREE.Object3D[] = []): Generator<void, Gathered> {
  root.updateWorldMatrix(true, true);
  const list = parts.flatMap((o) => { const chain = solid(o) ? chainOf(o, root) : null; return chain && !chain.some((n) => !n.visible && levels.includes(n)) ? [{ o, chain, g: o.geometry, v: stamp(o.geometry) }] : []; });
  let floor = (2 * least) ** 2, total = 0;
  const got: { p: Piece; q: Float32Array }[] = [], S = new Scratch();
  yield;
  const raise = () => {
    const all = new Float32Array(total);
    let o = 0;
    for (const { q } of got) { all.set(q, o); o += q.length; }
    floor = Math.max(floor, kth(all, total - most));
    total = 0;
    for (const x of got) {
      let n = 0;
      for (let i = 0; i < x.q.length; i++) if (x.q[i] >= floor && total + n < most) { x.q[n] = x.q[i]; if (n !== i) x.p.t.copyWithin(n * 9, i * 9, i * 9 + 9); n++; }
      x.q = x.q.subarray(0, n); x.p.t = x.p.t.subarray(0, n * 9); total += n;
    }
  };
  for (const { o, chain, g, v } of list) {
    const e = o.matrixWorld.elements, two = (o.material as THREE.Material).side === THREE.DoubleSide, at = Float32Array.of(e[12], e[13], e[14], e[0]);
    if (!shown(chain)) { got.push({ p: { mesh: o, g: null, v: 0, t: NONE, two, chain, at }, q: NONE }); continue; }
    whole(o);
    const n = yield* read(S, o, g, floor);
    if (!n) continue;
    got.push({ p: { mesh: o, g, v, t: S.T.slice(0, n * 9), two, chain, at }, q: S.Q.slice(0, n) });
    total += n;
    if (total > most * 1.5) raise();
    yield;
  }
  if (total > most) { raise(); yield; }
  const pieces = got.map((x) => x.p).filter((p) => p.t.length || !p.g), box = Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
  for (const { t } of pieces) for (let i = 0; i < t.length; i += 3) for (let d = 0; d < 3; d++) { const v = t[i + d]; if (v < box[d]) box[d] = v; if (v > box[d + 3]) box[d + 3] = v; }
  return new Gathered(pieces, floor, box);
}
