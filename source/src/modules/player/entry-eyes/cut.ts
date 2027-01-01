import * as THREE from 'three/webgpu';
import { clav, fing, fore, hand, upper } from '../../characters/rig.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

const SLEEVE = 0.6;

const ARM = new Uint8Array(256);
for (const s of [0, 1]) for (const b of [upper(s), fore(s), hand(s), fing(s)]) ARM[b] = s + 1;

const buf = (a: Attr) => (a as THREE.InterleavedBufferAttribute).data as THREE.InterleavedBuffer | undefined;
function readable(a: Attr | null | undefined): a is Attr {
  if (!a) return false;
  const b = buf(a), arr = b ? b.array : a.array;
  return !!arr && arr.length >= a.count * (b ? b.stride : a.itemSize);
}

const cuts = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry | null>();

export function cutArms(g: THREE.BufferGeometry, joints: ArrayLike<number>): THREE.BufferGeometry | null {
  let c = cuts.get(g);
  if (c === undefined) cuts.set(g, (c = cut(g, joints)));
  return c;
}

function cut(g: THREE.BufferGeometry, joints: ArrayLike<number>) {
  const { position: P, aBones: B, aWeights: W, aSkin: S } = g.attributes, I = g.index;
  const four = readable(B) && readable(W);
  if (!readable(I) || !readable(P) || g.groups.length || !(four || readable(S))) return null;
  if (!Object.values(g.attributes).every(readable)) return null;
  const elbow = joints[fore(0) * 3 + 1], top = elbow + (joints[upper(0) * 3 + 1] - elbow) * SLEEVE;
  const side = new Uint8Array(P.count);
  for (let i = 0; i < P.count; i++) {
    if (P.getY(i) > top) continue;
    let w = 0, sum = 0, sd = 0;
    if (four) {
      for (let c = 0; c < 4; c++) { const x = W.getComponent(i, c), a = ARM[B.getComponent(i, c)] ?? 0; sum += x; if (a && x > 0) { w += x; sd = a; } }
    } else if (S.getW(i) >= 0) {
      const x = S.getZ(i), a = ARM[S.getX(i)] ?? 0, b = ARM[S.getY(i)] ?? 0;
      sum = 1; w = (a ? x : 0) + (b ? 1 - x : 0); sd = a || b;
    }
    if (sd && w >= 0.6 * sum) side[i] = sd;
  }
  const from = I.array, used: number[] = [], to = new Int32Array(P.count).fill(-1), index: number[] = [];
  const spot = (i: number) => `${Math.round(P.getX(i) * 2000)},${Math.round(P.getY(i) * 2000)},${Math.round(P.getZ(i) * 2000)}`;
  const rim = new Set<string>(), high = (i: number) => side[i] > 0 && P.getY(i) > elbow;
  for (let t = 0; t + 2 < I.count; t += 3) {
    const a = from[t], b = from[t + 1], c = from[t + 2];
    if (!side[a] || side[b] !== side[a] || side[c] !== side[a]) {
      for (let j = t; j < t + 3; j++) if (high(from[j])) rim.add(spot(from[j]));
      continue;
    }
    for (const v of [a, b, c]) { if (to[v] < 0) { to[v] = used.length; used.push(v); } index.push(to[v]); }
  }
  if (!index.length) return null;

  const out = new THREE.BufferGeometry(), copies = new Map<THREE.InterleavedBuffer, THREE.InterleavedBuffer>();
  const gather = (src: THREE.TypedArray, n: number) => {
    const dst = new (src.constructor as new (n: number) => THREE.TypedArray)(used.length * n);
    for (let i = 0; i < used.length; i++) for (let c = 0; c < n; c++) dst[i * n + c] = src[used[i] * n + c];
    return dst;
  };
  for (const k in g.attributes) {
    const a = g.attributes[k], b = buf(a);
    if (b) {
      let c = copies.get(b);
      if (!c) copies.set(b, (c = new THREE.InterleavedBuffer(gather(b.array, b.stride), b.stride)));
      out.setAttribute(k, new THREE.InterleavedBufferAttribute(c, a.itemSize, (a as THREE.InterleavedBufferAttribute).offset, a.normalized));
    } else out.setAttribute(k, new THREE.BufferAttribute(gather(a.array, a.itemSize), a.itemSize, a.normalized));
  }
  const bones = out.attributes[four ? 'aBones' : 'aSkin'];
  for (let i = 0; i < used.length; i++) {
    const sd = side[used[i]], edge = rim.size > 0 && high(used[i]) && rim.has(spot(used[i]));
    for (let c = 0; c < (four ? 4 : 2); c++) {
      if (edge) bones.setComponent(i, c, clav(sd - 1));
      else if (ARM[bones.getComponent(i, c)] !== sd) bones.setComponent(i, c, upper(sd - 1));
    }
  }
  out.setIndex(new THREE.BufferAttribute(used.length < 65536 ? Uint16Array.from(index) : Uint32Array.from(index), 1));
  out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox;
  out.userData = { ...g.userData, shared: true }; out.name = g.name;
  g.addEventListener('dispose', () => out.dispose());
  return out;
}
