
import * as THREE from 'three/webgpu';

export type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Arr = THREE.TypedArray;
type ArrOf = new (n: number) => Arr;

export interface Corner { t: number; w: [number, number, number] }

export const cornerOf = (g: THREE.BufferGeometry, k: number) => (g.index ? g.index.array[k] : k);
export const triCount = (g: THREE.BufferGeometry) => Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3);

export function readable(g: THREE.BufferGeometry | undefined): g is THREE.BufferGeometry {
  if (!g || (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) return false;
  const P = g.attributes.position as Attr | undefined;
  if (!P || P.itemSize !== 3 || !P.count || !P.array?.length || Object.keys(g.morphAttributes).length) return false;
  if (g.index && (!g.index.array?.length || (g.index as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute)) return false;
  const n = (g.index ?? P).count;
  if (g.drawRange.start !== 0 || g.drawRange.count < n || g.indirect) return false;
  for (const k in g.attributes) {
    const a = g.attributes[k] as THREE.InstancedBufferAttribute;
    if (a.isInstancedBufferAttribute || (a as unknown as THREE.StorageBufferAttribute).isStorageBufferAttribute || !a.array?.length || a.count < P.count) return false;
  }
  return true;
}

interface Lane { src: Arr; dst: Arr; from: number; to: number; stride: number; dstride: number; size: number; round: boolean }

function lanes(g: THREE.BufferGeometry, out: THREE.BufferGeometry, n: number): Lane[] {
  const L: Lane[] = [], shared = new Map<THREE.InterleavedBuffer, THREE.InterleavedBuffer>();
  for (const [k, a] of Object.entries(g.attributes) as [string, Attr][]) {
    const il = a as THREE.InterleavedBufferAttribute;
    if (il.isInterleavedBufferAttribute) {
      let b = shared.get(il.data);
      if (!b) shared.set(il.data, (b = new THREE.InterleavedBuffer(new (il.data.array.constructor as ArrOf)(n * il.data.stride), il.data.stride)));
      const c = new THREE.InterleavedBufferAttribute(b, il.itemSize, il.offset, il.normalized);
      c.name = il.name;
      out.setAttribute(k, c);
      L.push({ src: il.data.array, dst: b.array, from: il.offset, to: il.offset, stride: il.data.stride, dstride: b.stride, size: il.itemSize, round: !(b.array instanceof Float32Array) });
    } else {
      const s = a as THREE.BufferAttribute, c = new THREE.BufferAttribute(new (s.array.constructor as ArrOf)(n * s.itemSize), s.itemSize, s.normalized);
      c.name = s.name; c.gpuType = s.gpuType;
      out.setAttribute(k, c);
      L.push({ src: s.array, dst: c.array, from: 0, to: 0, stride: s.itemSize, dstride: s.itemSize, size: s.itemSize, round: !(c.array instanceof Float32Array) });
    }
  }
  return L;
}

export const indexOf = (list: ArrayLike<number>, verts: number) =>
  new THREE.BufferAttribute(verts > 65535 ? Uint32Array.from(list) : Uint16Array.from(list), 1);

export function piece(g: THREE.BufferGeometry, tris: readonly number[], cut: readonly Corner[] = [], backs: readonly number[] = [], cutBacks: readonly Corner[] = []): THREE.BufferGeometry {
  const ix = g.index?.array, at = (k: number) => (ix ? ix[k] : k);
  const map = new Map<number, number>(), order: number[] = [], idx: number[] = [];
  const take = (v: number) => { let i = map.get(v); if (i === undefined) { i = order.length; map.set(v, i); order.push(v); } return i; };
  for (const t of tris) idx.push(take(at(t * 3)), take(at(t * 3 + 1)), take(at(t * 3 + 2)));
  const plain = order.length, backMap = new Map<number, number>(), backOrder: number[] = [];
  const extra: { c: Corner; flip: boolean }[] = [];
  const base = plain + new Set(backs.flatMap((t) => [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)])).size;
  const takeBack = (v: number) => { let i = backMap.get(v); if (i === undefined) { i = plain + backOrder.length; backMap.set(v, i); backOrder.push(v); } return i; };
  for (const t of backs) idx.push(takeBack(at(t * 3)), takeBack(at(t * 3 + 2)), takeBack(at(t * 3 + 1)));
  for (let i = 0; i + 2 < cut.length; i += 3) for (let k = 0; k < 3; k++) { idx.push(base + extra.length); extra.push({ c: cut[i + k], flip: false }); }
  for (let i = 0; i + 2 < cutBacks.length; i += 3) for (const k of [0, 2, 1]) { idx.push(base + extra.length); extra.push({ c: cutBacks[i + k], flip: true }); }
  const n = base + extra.length, out = new THREE.BufferGeometry(), L = lanes(g, out, n), names = Object.keys(g.attributes);
  L.forEach((l, li) => {
    const { src, dst, size } = l, name = names[li], facing = name === 'normal' || name === 'tangent';
    const a = g.attributes[name] as Attr, o = out.attributes[name] as Attr;
    const copy = (v: number, i: number) => { const f = v * l.stride + l.from, d = i * l.dstride + l.to; for (let c = 0; c < size; c++) dst[d + c] = src[f + c]; };
    const turn = (i: number) => { for (let c = 0; c < Math.min(3, size); c++) o.setComponent(i, c, -o.getComponent(i, c)); };
    for (let i = 0; i < plain; i++) copy(order[i], i);
    for (let i = 0; i < backOrder.length; i++) { copy(backOrder[i], plain + i); if (facing) turn(plain + i); }
    extra.forEach(({ c, flip }, j) => {
      const i = base + j, v0 = at(c.t * 3), v1 = at(c.t * 3 + 1), v2 = at(c.t * 3 + 2), d = i * l.dstride + l.to;
      for (let k = 0; k < size; k++) {
        const v = src[v0 * l.stride + l.from + k] * c.w[0] + src[v1 * l.stride + l.from + k] * c.w[1] + src[v2 * l.stride + l.from + k] * c.w[2];
        dst[d + k] = l.round ? Math.round(v) : v;
      }
      if (facing && size >= 3) {
        const x = a.getX(v0) * c.w[0] + a.getX(v1) * c.w[1] + a.getX(v2) * c.w[2], y = a.getY(v0) * c.w[0] + a.getY(v1) * c.w[1] + a.getY(v2) * c.w[2], z = a.getZ(v0) * c.w[0] + a.getZ(v1) * c.w[1] + a.getZ(v2) * c.w[2];
        const m = (Math.hypot(x, y, z) || 1) * (flip ? -1 : 1);
        o.setXYZ(i, x / m, y / m, z / m);
      }
    });
  });
  out.name = g.name;
  out.setIndex(indexOf(idx, n));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

export function rest(g: THREE.BufferGeometry, gone: ReadonlySet<number>): THREE.BufferGeometry {
  follow(g);
  const ix = g.index?.array, n = triCount(g), P = g.attributes.position;
  const A = ix ? (ix.constructor as ArrOf) : P.count > 65535 ? Uint32Array : Uint16Array;
  const arr = new A((n - gone.size) * 3), order = Int32Array.from(gone).sort();
  fill(arr, ix, n, order);
  const out = new THREE.BufferGeometry();
  out.name = g.name; out.userData = g.userData;
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  out.setIndex(new THREE.BufferAttribute(arr, 1));
  rests.set(out.index!, { src: g.index ?? null, order, n, seen: g.index?.version ?? 0, own: out.index!.version, copied: ix ? arr.slice() : null });
  if (!g.boundingSphere) g.computeBoundingSphere();
  out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox;
  return out;
}

function fill(arr: Arr, ix: ArrayLike<number> | null | undefined, n: number, order: Int32Array) {
  let o = 0, from = 0;
  const run = (to: number) => {
    if (to <= from) return;
    if (ix) { arr.set((ix as Arr).subarray(from * 3, to * 3), o); o += (to - from) * 3; } else for (let k = from * 3; k < to * 3; k++) arr[o++] = k;
  };
  for (let i = 0; i < order.length; i++) { run(order[i]); from = order[i] + 1; }
  run(n);
}
interface Rest { src: THREE.BufferAttribute | null; order: Int32Array; n: number; seen: number; own: number; copied: Arr | null }
const rests = new WeakMap<THREE.BufferAttribute, Rest>();

export function follow(g: THREE.BufferGeometry) { if (g.index) followIndex(g.index); }

function followIndex(ix: THREE.BufferAttribute) {
  const r = rests.get(ix);
  if (!r?.src || !r.copied) return;
  followIndex(r.src);
  if (r.src.version === r.seen || !r.src.array?.length) return;
  r.seen = r.src.version;
  const I = ix.array as Arr, was = r.copied, later: number[] = [];
  if (ix.version !== r.own) for (let i = 0; i + 2 < I.length; i += 3) if (I[i] !== was[i] || I[i + 1] !== was[i + 1] || I[i + 2] !== was[i + 2]) later.push(i, I[i], I[i + 1], I[i + 2]);
  fill(was, r.src.array, r.n, r.order);
  I.set(was);
  for (let k = 0; k < later.length; k += 4) { const i = later[k]; I[i] = later[k + 1]; I[i + 1] = later[k + 2]; I[i + 2] = later[k + 3]; }
  ix.clearUpdateRanges(); ix.needsUpdate = true;
  r.own = later.length ? -1 : ix.version;
}

export function goneIn(g: THREE.BufferGeometry, top: THREE.BufferGeometry, gone: ReadonlySet<number>): { gone: Set<number>; taken: Set<number> } | null {
  const chain: Rest[] = [], from = g.index ?? null;
  for (let ix = top.index ?? null; ix !== from;) {
    const r = ix ? rests.get(ix) : undefined;
    if (!r) return null;
    chain.push(r);
    ix = r.src;
  }
  let now = new Set(gone);
  const taken = new Set<number>();
  let back = new Map([...gone].map((t) => [t, t]));
  for (const r of chain.reverse()) {
    const next = new Set<number>(), nextBack = new Map<number, number>(), sorted = [...now].sort((a, b) => a - b);
    let k = 0;
    for (const t of sorted) {
      while (k < r.order.length && r.order[k] < t) k++;
      const o = back.get(t)!;
      if (r.order[k] === t) taken.add(o); else { next.add(t - k); nextBack.set(t - k, o); }
    }
    now = next; back = nextBack;
  }
  return { gone: now, taken };
}

export function trisOf(g: THREE.BufferGeometry, top: THREE.BufferGeometry, tris: ReadonlySet<number>): Map<number, number> | null {
  const out = new Map([...tris].map((t) => [t, t]));
  for (let ix = top.index ?? null; ix !== (g.index ?? null);) {
    const r = ix ? rests.get(ix) : undefined;
    if (!r) return null;
    for (const [k, t] of out) { let o = t; for (const q of r.order) { if (q > o) break; o++; } out.set(k, o); }
    ix = r.src;
  }
  return out;
}

export function dropRest(g: THREE.BufferGeometry) {
  for (const k of Object.keys(g.attributes)) g.deleteAttribute(k);
  g.dispose();
}
