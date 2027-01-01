
import * as THREE from 'three/webgpu';
import { easeCrotch } from '../../animdeform/crotch.ts';
import { followLegs } from '../../animdeform/hems.ts';
import { centreKnees } from '../../animdeform/knees.ts';
import { setLayout, type Layout } from '../../kit/layout.ts';
import type { Rig } from '../../rig.ts';

export interface Fitted { bones: Float32Array; wts: Float32Array }
interface Body { pos: Float32Array; bones: Float32Array; wts: Float32Array; fit?: Fitted }

const made = new WeakMap<ArrayLike<number>, Fitted>();

export function fitAway(list: { p: Body; index: THREE.BufferAttribute | null; kit?: Layout }[], rig: Rig) {
  const geos = list.map(({ p, index, kit }) => {
    const g = new THREE.BufferGeometry(), fit = (p.fit = { bones: p.bones.slice(), wts: p.wts.slice() });
    g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3));
    g.setAttribute('aBones', new THREE.BufferAttribute(fit.bones, 4));
    g.setAttribute('aWeights', new THREE.BufferAttribute(fit.wts, 4));
    g.setIndex(index);
    if (kit) setLayout(g, kit);
    return g;
  });
  easeCrotch(geos, rig);
  followLegs(geos, rig);
  centreKnees(geos, rig);
}
export const fitBuffers = (l: Body[]) => l.flatMap((p) => (p.fit ? [p.fit.bones.buffer as ArrayBuffer, p.fit.wts.buffer as ArrayBuffer] : []));

export function keepFit(p: Body) { if (p.fit) made.set(p.bones, p.fit); }

export function takeFit(geos: THREE.BufferGeometry[]) {
  if (!geos.length || !geos.every((g) => made.has(g.attributes.aBones.array))) return false;
  for (const g of geos) {
    const B = g.attributes.aBones.array as Float32Array, f = made.get(B)!;
    B.set(f.bones); (g.attributes.aWeights.array as Float32Array).set(f.wts);
    made.delete(B);
  }
  return true;
}
