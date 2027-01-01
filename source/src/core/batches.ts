import * as THREE from 'three/webgpu';
import type { Occlusion } from './occlusion.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Buf = THREE.BufferAttribute | THREE.InstancedInterleavedBuffer;
export type Batch = THREE.Mesh & { isInstancedMesh?: boolean; instanceMatrix?: THREE.InstancedBufferAttribute; instanceColor?: THREE.InstancedBufferAttribute | null; _batch?: State };

const MOST = 600;
const PAD = 0.3;

interface Lane { buf: Buf; stride: number; orig: Float32Array }
interface State {
  src: Buf; g: THREE.BufferGeometry; x: number; version: number; n: number; rev: number;
  boxes: Float32Array;
  seen: Uint8Array; was: Uint8Array; shown: number;
  lanes: Lane[] | null; moved: boolean;
}

const bufOf = (a: Attr): Buf => ('data' in a ? a.data : a) as Buf;
const at = (a: Attr) => ('data' in a ? { s: a.data.stride, o: a.offset } : { s: a.itemSize, o: 0 });
const plain = THREE.Object3D.prototype.onBeforeRender, plainAfter = THREE.Object3D.prototype.onAfterRender;

function source(o: Batch): Attr | undefined {
  return o.isInstancedMesh ? o.instanceMatrix : (o.geometry.attributes[o.userData.placements.at] as Attr | undefined);
}
const countOf = (o: Batch) => (o.isInstancedMesh ? o.count : (o.geometry as THREE.InstancedBufferGeometry).instanceCount);
const setCount = (o: Batch, n: number) => { if (o.isInstancedMesh) o.count = n; else (o.geometry as THREE.InstancedBufferGeometry).instanceCount = n; };

export function testable(o: Batch) {
  if (o.isInstancedMesh) return true;
  return (o.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry === true && o.userData.placements?.bounded === true;
}

function measure(o: Batch, S: State) {
  const g = o.geometry, e = o.matrixWorld.elements;
  if (!g.boundingBox) g.computeBoundingBox();
  const { min: lo, max: hi } = g.boundingBox!, B = S.boxes;
  if (o.isInstancedMesh) {
    const a = S.src.array, cx = (lo.x + hi.x) / 2, cy = (lo.y + hi.y) / 2, cz = (lo.z + hi.z) / 2, hx = (hi.x - lo.x) / 2, hy = (hi.y - lo.y) / 2, hz = (hi.z - lo.z) / 2;
    for (let i = 0; i < S.n; i++) {
      const k = i * 16;
      const x = a[k] * cx + a[k + 4] * cy + a[k + 8] * cz + a[k + 12], y = a[k + 1] * cx + a[k + 5] * cy + a[k + 9] * cz + a[k + 13], z = a[k + 2] * cx + a[k + 6] * cy + a[k + 10] * cz + a[k + 14];
      const rx = Math.abs(a[k]) * hx + Math.abs(a[k + 4]) * hy + Math.abs(a[k + 8]) * hz, ry = Math.abs(a[k + 1]) * hx + Math.abs(a[k + 5]) * hy + Math.abs(a[k + 9]) * hz, rz = Math.abs(a[k + 2]) * hx + Math.abs(a[k + 6]) * hy + Math.abs(a[k + 10]) * hz;
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const RX = Math.abs(e[0]) * rx + Math.abs(e[4]) * ry + Math.abs(e[8]) * rz + PAD, RY = Math.abs(e[1]) * rx + Math.abs(e[5]) * ry + Math.abs(e[9]) * rz + PAD, RZ = Math.abs(e[2]) * rx + Math.abs(e[6]) * ry + Math.abs(e[10]) * rz + PAD, j = i * 6;
      B[j] = X - RX; B[j + 1] = Y - RY; B[j + 2] = Z - RZ; B[j + 3] = X + RX; B[j + 4] = Y + RY; B[j + 5] = Z + RZ;
    }
    return;
  }
  const P = o.userData.placements, pa = g.attributes[P.at] as Attr, sa = g.attributes[P.scale] as Attr, A = at(pa), C = at(sa), a = bufOf(pa).array, c = bufOf(sa).array;
  const R = Math.hypot(Math.max(-lo.x, hi.x), Math.max(-lo.z, hi.z));
  for (let i = 0; i < S.n; i++) {
    const p = i * A.s + A.o, q = i * C.s + C.o, j = i * 6, x = a[p] + e[12], y = a[p + 1] + e[13], z = a[p + 2] + e[14];
    const r = R * Math.max(c[q], c[q + 2]) * 1.05 + 0.6;
    B[j] = x - r; B[j + 1] = y + Math.min(0, lo.y) * c[q + 1] - 0.3; B[j + 2] = z - r; B[j + 3] = x + r; B[j + 4] = y + hi.y * c[q + 1] * 1.03 + 0.6; B[j + 5] = z + r;
  }
}

function lanesOf(o: Batch): Lane[] | null {
  const g = o.geometry as THREE.InstancedBufferGeometry, out: Lane[] = [];
  const add = (a: Attr | null | undefined) => {
    if (!a) return;
    const buf = bufOf(a);
    if (!out.some((l) => l.buf === buf)) out.push({ buf, stride: at(a).s, orig: new Float32Array(0) });
  };
  if (o.isInstancedMesh) { if ((o as THREE.InstancedMesh).morphTexture) return null; add(o.instanceMatrix); add(o.instanceColor); }
  for (const k in g.attributes) {
    const b = bufOf(g.attributes[k]) as THREE.InstancedBufferAttribute & THREE.InstancedInterleavedBuffer;
    if (b.isInstancedBufferAttribute || b.isInstancedInterleavedBuffer) { if (b.meshPerAttribute !== 1) return null; add(g.attributes[k]); }
  }
  return out.every((l) => l.buf.array instanceof Float32Array) ? out : null;
}

function write(l: Lane, n: number) { l.buf.clearUpdateRanges(); l.buf.addUpdateRange(0, n * l.stride); l.buf.needsUpdate = true; }

function partition(S: State) {
  for (const l of S.lanes!) {
    const d = l.buf.array, s = l.orig, w = l.stride;
    let f = 0, b = S.shown;
    for (let i = 0; i < S.n; i++) { const to = (S.seen[i] ? f++ : b++) * w; for (let k = 0; k < w; k++) d[to + k] = s[i * w + k]; }
    write(l, S.n);
  }
}

export function inSight(o: Batch, occ: Occlusion, cam: THREE.Camera): number {
  const n = countOf(o), src = source(o);
  if (n > MOST || !src) { idle(o); return n; }
  const buf = bufOf(src), e = o.matrixWorld.elements, x = e[12] + e[13] * 3 + e[14] * 7 + e[0];
  let S = o._batch;
  if (!S || S.src !== buf || S.version !== buf.version || S.n !== n || S.g !== o.geometry || S.x !== x) {
    const cap = Math.max(n, 8);
    if (S?.moved && S.src === buf && S.version === buf.version) release(S);
    if (!S || S.src !== buf || S.g !== o.geometry) S = o._batch = { src: buf, g: o.geometry, x, version: 0, n, rev: -1, boxes: new Float32Array(cap * 6), seen: new Uint8Array(cap), was: new Uint8Array(cap), shown: n, lanes: null, moved: false };
    if (S.seen.length < n) { S.boxes = new Float32Array(cap * 6); S.seen = new Uint8Array(cap); S.was = new Uint8Array(cap); }
    S.n = n; S.x = x; S.version = buf.version; S.rev = -1; S.moved = false;
    measure(o, S);
  }
  if (S.rev !== occ.revision) {
    S.rev = occ.revision;
    const B = S.boxes;
    let shown = 0, same = S.moved;
    for (let i = 0, j = 0; i < n; i++, j += 6) {
      const v = occ.outside(B[j], B[j + 1], B[j + 2], B[j + 3], B[j + 4], B[j + 5]) || occ.hidesBox(B[j], B[j + 1], B[j + 2], B[j + 3], B[j + 4], B[j + 5]) ? 0 : 1;
      S.seen[i] = v; shown += v;
      if (v !== S.was[i]) same = false;
      if (v && o.userData.reorder !== true) { S.shown = n; return n; }
    }
    S.shown = shown;
    if (shown && shown < n && !same && sortable(o, S, cam)) { partition(S); S.was.set(S.seen); S.moved = true; S.version = buf.version; }
    else if (shown === n && S.moved) S.was.fill(1, 0, n);
  }
  occ.stats.copies += n - S.shown;
  return S.shown;
}

function sortable(o: Batch, S: State, cam: THREE.Camera) {
  if (S.moved) return true;
  const mat = o.material as THREE.Material, hooked = o.onBeforeRender === trimBefore;
  if (Array.isArray(mat) || mat.transparent || (!hooked && (o.onBeforeRender !== plain || o.onAfterRender !== plainAfter)) || !(S.lanes = lanesOf(o))) { o.userData.reorder = false; return false; }
  for (const l of S.lanes) { const len = S.n * l.stride; if (l.orig.length < len) l.orig = new Float32Array(len); l.orig.set((l.buf.array as Float32Array).subarray(0, len)); }
  trimCam = cam; o.onBeforeRender = trimBefore; o.onAfterRender = trimAfter;
  return true;
}

let trimCam: THREE.Camera | null = null;
function trimBefore(this: THREE.Object3D, _r: unknown, _s: unknown, cam: THREE.Camera) {
  const o = this as Batch, S = o._batch;
  if (S?.moved && cam === trimCam && S.version === S.src.version && S.shown < S.n) setCount(o, S.shown);
}
function trimAfter(this: THREE.Object3D, _r: unknown, _s: unknown, cam: THREE.Camera) {
  const o = this as Batch, S = o._batch;
  if (S?.moved && cam === trimCam && S.version === S.src.version) setCount(o, S.n);
}

function release(S: State) {
  for (const l of S.lanes!) { (l.buf.array as Float32Array).set(l.orig.subarray(0, S.n * l.stride)); write(l, S.n); }
  S.moved = false; S.version = S.src.version; S.rev = -1;
}

export function idle(o: Batch) { const S = o._batch; if (S?.moved) { S.shown = S.n; S.rev = -1; S.was.fill(1, 0, S.n); } }

export function ownOrder(o: Batch) { const S = o._batch; if (S?.moved && S.src === o.instanceMatrix && S.version === S.src.version) release(S); }
