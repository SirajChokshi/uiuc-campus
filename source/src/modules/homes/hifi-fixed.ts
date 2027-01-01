import * as THREE from 'three/webgpu';

export function someOf(g: THREE.BufferGeometry, flags: Uint8Array, want: number) {
  const idx: number[] = [];
  flags.forEach((f, t) => { if (f === want) for (let k = t * 3; k < t * 3 + 3; k++) idx.push(g.index ? g.index.getX(k) : k); });
  const c = g.clone(); c.clearGroups(); c.setIndex(idx);
  return c;
}
