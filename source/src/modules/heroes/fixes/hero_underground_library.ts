
import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { borrowed, floats, meshesOf, move, reshape, withAttributes, type Face } from './_south.ts';

export function sink(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const P = g.attributes.position;
  if (!P) return null;
  const p = floats(P);
  for (let i = 1; i < p.length; i += 3) p[i] -= 0.003;
  const out = withAttributes(g, { position: new THREE.BufferAttribute(p, 3) });
  out.boundingBox = out.boundingSphere = null;
  return out;
}

const brick = (f: Face) => f.uv[0] < 0.25 && f.uv[1] > 0.25 && f.uv[1] < 0.5 && f.col[0] > f.col[2] * 1.3;

const fix: HeroFix = {
  revisions: ['2026-12-29T08:49:44Z'],
  library: 512,
  model(scene, at) {
    if (at.level === 0) reshape(meshesOf(scene, /^paving_brick$/), sink);
    if (at.level !== 1) return;
    const pavers = borrowed('pavers'), wall = borrowed('brick_red');
    for (const m of meshesOf(scene, /^mid_stone$/)) {
      move(m, pavers, (f) => brick(f) && f.n[1] > 0.7, 0.68);
      move(m, wall, (f) => brick(f) && Math.abs(f.n[1]) < 0.3, 1.25);
    }
  },
};
export default fix;
