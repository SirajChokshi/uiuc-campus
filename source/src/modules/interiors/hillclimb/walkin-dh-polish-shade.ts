
import * as THREE from 'three/webgpu';
import type { Face, P3 } from './walkin-dh-look-shape.ts';

type Any = any;

const UPRIGHT = 0.58, DOWN = 0.35;

export function facingOf(n: P3, ax: number): number {
  if (ax !== 1) return 1 + 0.15 * n[1];
  if (n[1] < 0) return UPRIGHT + (UPRIGHT - DOWN) * n[1];
  return UPRIGHT + (1 - UPRIGHT) * n[1] + 0.06 * n[0] * (1 - n[1]);
}

export const toneOf = (slot: Face['slot'], n: P3, k: number, ax: number) => {
  const f = facingOf(n, ax);
  return Math.min(1.15, slot === 'nose' && ax === 1 && n[1] > 0.2 ? k * Math.max(f, 1) * 1.1 : k * f);
};

let known: [object, object] | undefined;
const standard = (m: Any) => (known ??= [new THREE.MeshStandardNodeMaterial(), new THREE.MeshPhysicalNodeMaterial()])[m.isMeshPhysicalNodeMaterial ? 1 : 0];

export function toned(m: THREE.Material): THREE.Material | null {
  const s = m as Any;
  if (!s.isMeshStandardMaterial || s.colorNode) return null;
  const c = s.clone();
  if (s.isNodeMaterial) for (const k of Object.keys(s)) {
    if (k === '_listeners' || Object.hasOwn(standard(s), k)) continue;
    const a = s[k];
    c[k] = a && !a.isTexture && typeof a.clone === 'function' ? a.clone() : a;
  }
  c.vertexColors = true;
  return c;
}

export function tones(g: THREE.BufferGeometry, k: ArrayLike<number>) {
  const a = new Float32Array(k.length * 3);
  for (let i = 0; i < k.length; i++) a[i * 3] = a[i * 3 + 1] = a[i * 3 + 2] = k[i];
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
