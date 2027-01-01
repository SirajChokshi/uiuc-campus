import type * as THREE from 'three/webgpu';

export const chained = (w: number, h: number, layers = 1) => Math.round(((w * h * 4 * layers) * 4) / 3);

export function borrowed(root: THREE.Object3D, apart: (o: THREE.Object3D) => boolean): Set<object> | null {
  let out: Set<object> | null = null;
  for (const c of root.children) {
    if (!apart(c)) continue;
    const s = (out ??= new Set());
    c.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const q of Array.isArray(m) ? m : [m]) s.add(q); });
  }
  return out;
}
