import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { floats, meshesOf, withAttributes } from './_south.ts';

const LIP = 0.03;
const SCALE = 0.33;

export function calmLips(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index;
  if (!P || !N || !U || !I || N.itemSize !== 3 || U.itemSize !== 2) return null;
  const key = (i: number) => `${Math.round(P.getX(i) * 500)},${Math.round(P.getY(i) * 500)},${Math.round(P.getZ(i) * 500)}`;
  const slope = new Map<string, number>(), lips: number[] = [];
  for (let t = 0; t + 2 < I.count; t += 3) {
    const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2);
    if (N.getY(a) > 0.6) { for (const i of [a, b, c]) slope.set(key(i), i); continue; }
    if (N.getY(a) > -0.2) continue;
    const ya = P.getY(a), yb = P.getY(b), yc = P.getY(c), va = U.getY(a), vb = U.getY(b), vc = U.getY(c);
    if (Math.max(ya, yb, yc) - Math.min(ya, yb, yc) < LIP && Math.max(va, vb, vc) - Math.min(va, vb, vc) < 1e-4) lips.push(a, b, c);
  }
  if (!lips.length) return null;
  const n = floats(N), uv = floats(U);
  for (let t = 0; t < lips.length; t += 3) {
    const top = Math.max(P.getY(lips[t]), P.getY(lips[t + 1]), P.getY(lips[t + 2]));
    for (let k = 0; k < 3; k++) {
      const i = lips[t + k], s = slope.get(key(i));
      if (s !== undefined) { n[i * 3] = N.getX(s); n[i * 3 + 1] = N.getY(s); n[i * 3 + 2] = N.getZ(s); }
      else {
        const x = N.getX(i), y = N.getY(i), z = N.getZ(i), h = Math.hypot(x, z) || 1;
        n[i * 3] = (x / h) * -y; n[i * 3 + 1] = h; n[i * 3 + 2] = (z / h) * -y;
      }
      uv[i * 2 + 1] = U.getY(i) + (top - P.getY(i)) * SCALE;
    }
  }
  return withAttributes(g, { normal: new THREE.BufferAttribute(n, 3), uv: new THREE.BufferAttribute(uv, 2) });
}

const fix: HeroFix = {
  model(scene, at) {
    if (at.level !== 0) return;
    for (const m of meshesOf(scene, /^roofing$/)) {
      const g = calmLips(m.geometry);
      if (g) m.geometry = g;
    }
  },
};
export default fix;
