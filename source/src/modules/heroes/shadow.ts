import * as THREE from 'three/webgpu';
import type { Soup } from './shape.ts';

let mat: THREE.MeshBasicNodeMaterial | null = null;

export function caster(s: Soup, push = 0.3) {
  mat ??= new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
  g.setIndex(new THREE.BufferAttribute(s.idx, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.instanceCount = 0;
  const c = new THREE.Mesh(g, mat);
  c.name = 'shadow'; c.castShadow = true; c.matrixAutoUpdate = false;
  c.raycast = () => {};
  c.onBeforeShadow = () => { g.instanceCount = 1; };
  c.onBeforeRender = (_r, _s, light) => {
    if (!g.instanceCount || !c.parent) return;
    const e = light.matrixWorld.elements;
    c.matrixWorld.makeTranslation(-e[8] * push, -e[9] * push, -e[10] * push).premultiply(c.parent.matrixWorld);
  };
  c.onAfterShadow = () => { g.instanceCount = 0; };
  return c;
}
