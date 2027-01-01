import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { Buf } from './kit.ts';

const kept = new WeakMap<Buf, number[]>();
const shows = (m: THREE.Material) => m.transparent || m.alphaTest > 0;

function room(b: Buf, n: number) {
  let a = kept.get(b);
  if (!a) kept.set(b, (a = []));
  while (a.length < b.n - n) a.push(1);
  return a;
}

export function readVertexAlpha(b: Buf, from: THREE.BufferGeometry, m: THREE.Material, coloured: boolean) {
  const C = from.attributes.color, n = from.attributes.position.count;
  if (!coloured || C?.itemSize !== 4 || !shows(m)) {
    const a = kept.get(b);
    if (a) while (a.length < b.n) a.push(1);
    return;
  }
  const a = room(b, n);
  for (let i = 0; i < n; i++) a.push(C.getW(i));
}

export function copyVertexAlpha(b: Buf, src: Buf) {
  const s = kept.get(src);
  if (!s && !kept.has(b)) return;
  const a = room(b, src.n);
  for (let i = 0; i < src.n; i++) a.push(s?.[i] ?? 1);
}

export function withVertexAlpha(g: THREE.BufferGeometry, b: Buf, m: THREE.MeshBasicNodeMaterial, src: THREE.Material) {
  const a = kept.get(b);
  if (!a || !g.attributes.albedo || a.every((v) => v >= 0.995)) return g;
  const out = new Float32Array(b.n * 4);
  for (let i = 0; i < b.n; i++) { out[i * 4] = b.col[i * 3]; out[i * 4 + 1] = b.col[i * 3 + 1]; out[i * 4 + 2] = b.col[i * 3 + 2]; out[i * 4 + 3] = a[i]; }
  g.setAttribute('albedo', new THREE.BufferAttribute(out, 4));
  const alpha = (attribute('albedo', 'vec4') as unknown as THREE.Node<'vec4'>).a;
  m.opacityNode = (src.transparent || !m.opacityNode ? alpha.mul(src.opacity) : (m.opacityNode as THREE.Node<'float'>).mul(alpha)) as THREE.Node<'float'>;
  if (!src.transparent) m.alphaTest = src.alphaTest;
  return g;
}
