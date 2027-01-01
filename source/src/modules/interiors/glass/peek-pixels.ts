
import type * as THREE from 'three/webgpu';
import { dropOnceSent } from '../../../core/gpu-pixels.ts';
import { dropFinal } from '../../../core/hillclimb/mem/pix-drop.ts';

export function release(t: THREE.Texture) {
  t.dispose();
  if (!t.image) return;
  dropOnceSent(t);
  t.onUpdate!(t);
}

export function ownPixels(renderer: unknown, root: THREE.Object3D) {
  const all = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as unknown as Record<string, THREE.DataTexture | null> | undefined;
    if (m) for (const k of Object.keys(m)) { const t = m[k]; if (t?.isDataTexture || (t as THREE.DataArrayTexture | null)?.isDataArrayTexture) all.add(t!); }
  });
  for (const t of all) dropFinal(renderer, t);
  return { dispose() { for (const t of all) release(t); all.clear(); } };
}
