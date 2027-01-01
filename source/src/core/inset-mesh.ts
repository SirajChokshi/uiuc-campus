import * as THREE from 'three/webgpu';
import { clipTriangles, grow, type Clipped, type InsetCut, type Run } from './insets.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Typed = THREE.TypedArray;

export interface CutOptions {
  matrix?: THREE.Matrix4;
  ranges?: readonly (readonly [number, number])[];
  flat?: Record<string, number>;
  final?: boolean;
  inPlace?: boolean;
  manual?: boolean;
}

export interface CutMesh {
  geometry: THREE.BufferGeometry;
  clipped: Clipped;
  ranges: [number, number][];
}

export function follow(g: THREE.BufferGeometry, runs: readonly Run[], write: (r: Run, live: Uint32Array | null) => void) {
  const offs = runs.map((r) => {
    const src = Uint32Array.from((g.index!.array as Uint32Array).subarray(r.start, r.end));
    return r.cut.watch((open) => write(r, open ? null : src));
  });
  const stop = () => { offs.forEach((f) => f()); g.removeEventListener('dispose', stop); };
  g.addEventListener('dispose', stop);
  return stop;
}

export function paint(attr: THREE.BufferAttribute, r: { start: number; end: number }, live: ArrayLike<number> | null) {
  const a = attr.array as Uint32Array;
  if (live) a.set(live, r.start); else a.fill(a[r.start], r.start, r.end);
  attr.addUpdateRange(r.start, r.end - r.start);
  attr.needsUpdate = true;
}

const cutOnes = new WeakSet<THREE.BufferGeometry>();
export const isCut = (g: THREE.BufferGeometry) => cutOnes.has(g);
export const toggle = (g: THREE.BufferGeometry, runs: readonly Run[]) => follow(g, runs, (r, live) => paint(g.index!, r, live));

const instanced = (a: Attr) => !!((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute || ((a as THREE.InterleavedBufferAttribute).data as THREE.InstancedInterleavedBuffer | undefined)?.isInstancedInterleavedBuffer);

function positions(a: Attr): [ArrayLike<number>, number] {
  const plain = a as THREE.BufferAttribute;
  if (!(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && plain.itemSize === 3 && (plain.array instanceof Float32Array)) return [plain.array, 3];
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return [out, 3];
}

export function reaches(g: THREE.BufferGeometry, cuts: readonly InsetCut[], m?: THREE.Matrix4) {
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!.clone();
  if (b.isEmpty()) return false;
  if (m) b.applyMatrix4(m);
  const q = [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
  return cuts.some((c) => c.touches(q));
}

export function cutGeometry(g: THREE.BufferGeometry, cuts: readonly InsetCut[], o: CutOptions = {}): CutMesh | null {
  const P = g.attributes.position as Attr | undefined;
  if (!cuts.length || !P?.count || !reaches(g, cuts, o.matrix)) return null;
  const [pos, stride] = positions(P);
  const index = g.index ? (g.index.array as ArrayLike<number>) : null, total = index ? index.length : P.count;
  const ranges: readonly (readonly [number, number])[] = o.ranges ?? (g.groups.length && !o.ranges ? g.groups.map((q) => [q.start, Math.min(total, q.start + q.count)] as [number, number]) : [[0, total]]);
  const c = clipTriangles(cuts, pos, stride, index, ranges, o.matrix?.elements, P.count);
  if (!c) return null;

  let idx = c.idx, out = c.ranges;
  if (o.final) {
    idx = [];
    let r = 0;
    out = c.ranges.map(([a, b]) => {
      const from = idx.length, first = c.runs[r] && c.runs[r].start >= a && c.runs[r].start < b ? c.runs[r].start : b;
      while (r < c.runs.length && c.runs[r].start < b) r++;
      for (let i = a; i < first; i++) idx.push(c.idx[i]);
      return [from, idx.length];
    });
  }

  const to = o.inPlace ? g : new THREE.BufferGeometry();
  to.userData = g.userData;
  const shared = new Map<THREE.InterleavedBuffer, THREE.InterleavedBuffer>();
  const masks = new Map<THREE.InterleavedBuffer, number>();
  for (const [k, a] of Object.entries(g.attributes) as [string, Attr][]) {
    const i = a as THREE.InterleavedBufferAttribute;
    if (i.isInterleavedBufferAttribute && o.flat?.[k]) masks.set(i.data, (masks.get(i.data) ?? 0) | (o.flat[k] << i.offset));
  }
  for (const [k, a] of Object.entries(g.attributes) as [string, Attr][]) {
    const i = a as THREE.InterleavedBufferAttribute, b = a as THREE.BufferAttribute;
    if (instanced(a) || a.count !== c.base) { to.setAttribute(k, a); continue; }
    const whole = (arr: THREE.TypedArray) => !a.normalized && !(arr instanceof Float32Array || arr instanceof Float64Array);
    if (i.isInterleavedBufferAttribute) {
      let d = shared.get(i.data);
      if (!d) shared.set(i.data, (d = new THREE.InterleavedBuffer(grow(i.data.array as Float32Array, i.data.stride, c, whole(i.data.array) ? -1 : masks.get(i.data) ?? 0) as Typed, i.data.stride)));
      to.setAttribute(k, new THREE.InterleavedBufferAttribute(d, i.itemSize, i.offset, i.normalized));
    } else {
      const n = new THREE.BufferAttribute(grow(b.array as Float32Array, b.itemSize, c, o.flat?.[k] ?? (whole(b.array) ? -1 : 0), k === 'normal' ? 0 : -1), b.itemSize, b.normalized);
      n.gpuType = b.gpuType;
      to.setAttribute(k, n);
    }
  }
  to.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  if (!o.inPlace) {
    to.boundingBox = g.boundingBox!.clone();
    to.boundingSphere = g.boundingSphere?.clone() ?? to.boundingBox.getBoundingSphere(new THREE.Sphere());
    to.name = g.name;
  }
  if (g.groups.length && !o.ranges) to.groups = g.groups.map((q, k) => ({ start: out[k][0], count: out[k][1] - out[k][0], materialIndex: q.materialIndex }));
  if (!o.final && c.runs.length) cutOnes.add(to);
  if (!o.final && !o.manual) toggle(to, c.runs);
  return { geometry: to, clipped: c, ranges: out };
}
