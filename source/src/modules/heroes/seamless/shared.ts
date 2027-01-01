

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { writeFloats } from '../bake.ts';

type N = any;
const T: N = TSL;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

type Scheduled = THREE.Material & { _heroSchedule?: THREE.Vector3 };

export function setSchedule(m: THREE.Material, share: number, seed: number) {
  (m as Scheduled)._heroSchedule = new THREE.Vector3(share, seed % 997, share);
}

export function setOverShare(m: THREE.Material, share: number, seed: number) {
  if (!(m as Scheduled)._heroSchedule) setSchedule(m, share, seed);
  (m as Scheduled)._heroSchedule!.z = share;
}

export function schedule(): { share: N; seed: N; over: N } {
  const v = T.materialReference('_heroSchedule', 'vec3');
  return { share: v.x, seed: v.y, over: v.z };
}

const interleaved = (a: Attr) => !!(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
const isFloat = (a: Attr) => !interleaved(a) && a.array instanceof Float32Array && !a.normalized;

function read(a: Attr, size: number, fill = 0): Float32Array {
  if (isFloat(a) && a.itemSize === size && a.array.length === a.count * size) return a.array as Float32Array;
  const out = new Float32Array(a.count * size);
  if (fill && a.itemSize < size) out.fill(fill);
  writeFloats(a, size, out, 0);
  return out;
}

const srgb = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const SEEN = Float32Array.from({ length: 256 }, (_, i) => srgb(i / 255));
const NEAR = 2;

const wide = new WeakSet<Attr>();

function colors(a: Attr): Attr | null {
  const arr = a.array, n = a.count;
  if (wide.has(a)) return a;
  if (!interleaved(a) && a.normalized && arr instanceof Uint8Array) {
    if (a.itemSize === 4) return a;
    const out = new Uint8Array(n * 4);
    for (let i = 0, j = 0; j < out.length; i += 3, j += 4) { out[j] = arr[i]; out[j + 1] = arr[i + 1]; out[j + 2] = arr[i + 2]; out[j + 3] = 255; }
    return new THREE.BufferAttribute(out, 4, true);
  }
  const f = read(a, 4, 1), out = new Uint8Array(n * 4);
  let fine = false;
  for (let i = 0; i < out.length; i++) {
    const v = f[i];
    if (!(v >= 0 && v <= 1)) return null;
    const b = (out[i] = Math.round(v * 255));
    if (!fine && b < 128 && Math.abs(v * 255 - b) > 1e-3 && Math.abs(srgb(v) - SEEN[b]) > NEAR) fine = true;
  }
  if (!fine) return new THREE.BufferAttribute(out, 4, true);
  const w = new Uint16Array(n * 4);
  for (let i = 0; i < w.length; i++) w[i] = Math.round(f[i] * 65535);
  const out16 = new THREE.BufferAttribute(w, 4, true);
  wide.add(out16);
  return out16;
}

function secondUv(a: Attr): Attr {
  if (!interleaved(a) && a.normalized && a.array instanceof Uint16Array) return a;
  const f = read(a, 2), out = new Uint16Array(a.count * 2);
  for (let i = 0; i < out.length; i++) {
    const v = f[i];
    if (!(v >= 0 && v <= 1)) return isFloat(a) ? a : new THREE.BufferAttribute(f, 2);
    out[i] = Math.round(v * 65535);
  }
  return new THREE.BufferAttribute(out, 2, true);
}

const STANDARD = new Set<unknown>([THREE.MeshStandardMaterial, THREE.MeshStandardNodeMaterial]);

const whitened = new WeakSet<THREE.Material>();

function tintable(m: THREE.MeshStandardNodeMaterial) {
  return STANDARD.has(m.constructor) && !m.vertexColors && !m.transparent && !(m.alphaTest > 0) && !m.alphaHash && !m.alphaToCoverage
    && (!m.colorNode || !!m.map || !!m.emissiveMap);
}

export function evenLayout(root: THREE.Object3D, own: ReadonlySet<THREE.Material> = new Set()) {
  const parts = (root.children as THREE.Mesh[]).filter((o) => {
    const g = o.geometry as THREE.InstancedBufferGeometry | undefined;
    return o.isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh && !!g?.attributes.position && !g.isInstancedBufferGeometry && !!o.material && !Array.isArray(o.material) && !Object.keys(g.morphAttributes).length;
  });
  const plain = new Set<THREE.Object3D>(parts.filter((o) => !(o as THREE.InstancedMesh).isInstancedMesh)), fixed = new Set<unknown>();
  for (const o of root.children as THREE.Mesh[]) if (!plain.has(o)) fixed.add(o.material).add(o.geometry);
  for (const o of parts) if (fixed.has(o.material) || fixed.has(o.geometry)) fixed.add(o.material).add(o.geometry);
  for (const o of parts) {
    const g = o.geometry, m = o.material as THREE.MeshStandardNodeMaterial;
    if (own.has(m) && !fixed.has(m) && (tintable(m) || whitened.has(m))) {
      g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count * 4).fill(255), 4, true));
      m.vertexColors = true; whitened.add(m);
    }
    for (const k in g.attributes) {
      const a = g.attributes[k] as Attr;
      let b: Attr | null = a;
      if (k === 'color') { if (m.vertexColors && (a.itemSize === 3 || a.itemSize === 4)) b = colors(a); }
      else if (k === 'uv1' && a.itemSize === 2) b = secondUv(a);
      else if (!isFloat(a) && ((k === 'position' || k === 'normal') ? a.itemSize === 3 : k.startsWith('uv') && a.itemSize === 2)) b = new THREE.BufferAttribute(read(a, a.itemSize), a.itemSize);
      if (b && b !== a) g.setAttribute(k, b);
    }
  }
}
