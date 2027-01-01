import * as THREE from 'three/webgpu';
import { castFor } from './climb/player/thrift.ts';
import { lighten } from './thinner.ts';

let budget = 0, reach = 0, used = 0;
const casters = new Set<THREE.Object3D>();

export function enableCasting(count: number, range: number) { budget = count; reach = range; }
export function startCasting() {
  for (const o of casters) o.castShadow = false;
  casters.clear(); used = 0;
}

export function castOwn(holder: THREE.Object3D | undefined, dist: number, always = false) {
  if (!budget || !holder || !holder.parent?.visible) return false;
  if (!always && (dist > reach || used >= budget)) return false;
  if (!always) used++;
  else {
    const c = castFor(holder);
    if (c !== undefined) { if (c) { c.castShadow = true; casters.add(c); } return true; }
  }
  for (const o of holder.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m.material as THREE.Material).transparent) continue;
    m.castShadow = true; casters.add(m); lighten(m);
  }
  return true;
}
