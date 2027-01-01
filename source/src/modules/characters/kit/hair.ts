import type * as THREE from 'three/webgpu';
import { SURF } from '../roles.ts';
import type { KitLevel } from './assemble.ts';
import { layoutOf } from './layout.ts';

export function hairOf(root: THREE.Object3D, L: KitLevel): (Uint8Array | null)[] {
  const from = new Map<unknown, THREE.BufferGeometry>();
  root.traverse((o) => { const g = (o as THREE.Mesh).geometry, l = layoutOf(g); if (l) from.set(l, g); });
  return L.shared.map(({ piece, layout }) => {
    const g = from.get(layout), n = piece.geometry.attributes.position.count;
    if (piece.material.name === 'hair') return new Uint8Array(n).fill(1);
    const S = g?.attributes._surf;
    if (!S || S.count !== n) return null;
    const h = new Uint8Array(n);
    for (let i = 0; i < n; i++) h[i] = Math.round((S.getX(i) * 255) / 16) >= SURF.hair ? 1 : 0;
    return h.includes(1) ? h : null;
  });
}
