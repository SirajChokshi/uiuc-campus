
import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { borrowed, meshesOf, move, reshape, withAttributes, type Face } from './_south.ts';

export function rewind(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const P = g.attributes.position, N = g.attributes.normal, I = g.index;
  if (!P || !N || !I) return null;
  const idx = Uint32Array.from({ length: I.count }, (_, i) => I.getX(i));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let hit = false;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const i = idx[t];
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, idx[t + 1]).sub(a); c.fromBufferAttribute(P, idx[t + 2]).sub(a);
    b.cross(c);
    if (b.lengthSq() < 1e-10) continue;
    if (b.normalize().dot(c.fromBufferAttribute(N, i)) < -0.9) { idx[t] = idx[t + 1]; idx[t + 1] = i; hit = true; }
  }
  if (!hit) return null;
  const out = withAttributes(g, {});
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

export const upright = ({ p: [[x, y]], col: [r, , b] }: Face) => (x > 40 && x < 80) || y > 15 || (b > 0.75 && r - b > 0.03);

const fix: HeroFix = {
  revisions: ['2026-12-29T07:09:44Z'],
  library: 512,
  model(scene, at) {
    if (at.level === 0) reshape(meshesOf(scene, /^shr_sc_concrete_smooth/), rewind);
    if (at.level !== 1) return;
    const boards = borrowed('siding_batten_wall');
    for (const m of meshesOf(scene, /^painted_shingle$/)) move(m, boards, upright, 0.7, 1.4);
  },
};
export default fix;
