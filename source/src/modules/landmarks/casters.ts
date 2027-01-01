import * as THREE from 'three/webgpu';
import { castReach } from '../../core/shadow-reach.ts';
import type { Packed } from './pack.ts';

const PUSH = 0.4;
const COARSE = 0.25;

export function makeCaster(mid: THREE.Mesh, mat: THREE.Material, p: Packed, at: ArrayLike<number>, near: () => boolean) {
  const full = p.cast.length, light = p.castCoarse ?? p.cast;
  const idx = p.cast instanceof Uint16Array ? new Uint16Array(full + light.length) : new Uint32Array(full + light.length);
  idx.set(p.cast); idx.set(light, full);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', mid.geometry.attributes.position);
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingBox = mid.geometry.boundingBox; g.boundingSphere = mid.geometry.boundingSphere;
  const b = p.box.map((v, i) => v + at[i % 3]);
  const c = new THREE.Mesh(g, mat);
  c.matrixAutoUpdate = false;
  c.name = 'shadow'; c.castShadow = true; c.visible = false; c.count = 0;
  c.raycast = () => {};
  c.onBeforeShadow = (_r, _o, cam) => {
    const r = castReach(cam);
    if (r && !r.hits(b[0], b[1], b[2], b[3], b[4], b[5])) return;
    c.count = 1;
    if (r && r.texel >= COARSE) g.setDrawRange(full, light.length); else g.setDrawRange(0, full);
  };
  c.onBeforeRender = (_r, _s, sun) => {
    if (!c.count) return;
    const e = sun.matrixWorld.elements, k = near() ? PUSH : 0;
    c.matrix.makeTranslation(-e[8] * k, -e[9] * k, -e[10] * k);
    c.updateMatrixWorld(true);
  };
  c.onAfterShadow = () => { c.count = 0; };
  return c;
}
