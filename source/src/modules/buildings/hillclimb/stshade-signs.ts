
import * as THREE from 'three/webgpu';
import type { N } from '../material.ts';

type Graph = { color: N; mask: N; glow: N };

export function sharedGraphs(make: (mat: THREE.MeshStandardNodeMaterial, w: number, h: number) => N) {
  const graphs = new Map<string, Graph>();
  return (mat: THREE.MeshStandardNodeMaterial, w: number, h: number) => {
    const key = `${w}x${h}`;
    let g = graphs.get(key);
    if (!g) {
      const first = new THREE.MeshStandardNodeMaterial(), glow = make(first, w, h);
      graphs.set(key, (g = { color: first.colorNode, mask: first.maskNode, glow }));
    }
    mat.colorNode = g.color; mat.maskNode = g.mask; mat.emissiveNode = g.glow;
  };
}
