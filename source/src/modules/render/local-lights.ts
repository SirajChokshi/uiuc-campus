import * as THREE from 'three/webgpu';
import { If, type N } from './tsl.ts';

export function lit(all: THREE.Light[], spare: THREE.Light[]): THREE.Light[] {
  for (let i = 0; i < all.length; i++) {
    if (all[i].intensity !== 0) continue;
    spare.length = 0;
    for (const l of all) if (l.intensity !== 0) spare.push(l);
    return spare;
  }
  return all;
}

export function buildLights(b: N, nodes: N[]) {
  for (let i = 0; i < nodes.length; i++) {
    if (!nodes[i].countNode || !(b.context.lightingModel instanceof THREE.PhysicalLightingModel)) { nodes[i].build(b); continue; }
    const loops = [nodes[i]];
    while (nodes[i + 1]?.countNode) loops.push(nodes[++i]);
    const count = loops.map((l) => l.countNode).reduce((a, c) => a.add(c));
    If(count.greaterThan(0), () => { for (const l of loops) l.build(b); });
  }
}
