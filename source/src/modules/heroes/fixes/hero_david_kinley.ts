import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { floats, meshesOf, reshape, withAttributes } from './_south.ts';

const TREAD = 0.7, RISER = 0.38;

export function shadeConcrete(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const C = g.attributes.color, N = g.attributes.normal;
  if (!C || !N) return null;
  const c = floats(C), n = C.itemSize;
  let hit = false;
  for (let i = 0; i < C.count; i++) {
    if (C.getZ(i) - C.getX(i) < 0.025) continue;
    const k = N.getY(i) > 0.7 ? TREAD : RISER;
    for (let j = 0; j < 3; j++) c[i * n + j] *= k;
    hit = true;
  }
  return hit ? withAttributes(g, { color: new THREE.BufferAttribute(c, n) }) : null;
}

const fix: HeroFix = {
  revisions: ['2026-12-29T06:24:18Z', '2026-12-29T10:56:54Z'],
  model(scene, at) {
    if (at.level === 1) reshape(meshesOf(scene, /^shr_hdtrim/), shadeConcrete);
  },
};
export default fix;
