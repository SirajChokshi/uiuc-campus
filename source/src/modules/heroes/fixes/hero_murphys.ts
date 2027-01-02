import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { meshesOf } from './_north.ts';

const EDGE = 14.6, FRONT = 3.98;
const WIDTH = 0.09, BACK = 0.185, LAP = 0.005;

type Corner = Record<string, number[]>;

function clip(poly: Corner[], x: number): Corner[] {
  const out: Corner[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], da = a.position[0] - x, db = b.position[0] - x;
    if (da >= 0) out.push(a);
    if ((da >= 0) === (db >= 0)) return;
    const t = da / (da - db), c: Corner = {};
    for (const k in a) c[k] = a[k].map((v, j) => v + (b[k][j] - v) * t);
    out.push(c);
  });
  return out;
}

const fix: HeroFix = {
  revisions: [11],
  model(scene) {
    scene.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const mesh of meshesOf(scene, /^(nb_surface|mid_walls|emissive_distant)$/)) {
      const g = mesh.geometry, P = g.attributes.position, names = Object.keys(g.attributes), count = g.index?.count ?? P.count;
      const world = (i: number) => v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).toArray();
      const corner = (i: number): Corner => {
        const c: Corner = {};
        for (const k of names) {
          const a = g.attributes[k];
          c[k] = Array.from({ length: a.itemSize }, (_, j) => a.getComponent(i, j));
        }
        c.position = world(i);
        if (c.normal) c.normal = v.set(c.normal[0], c.normal[1], c.normal[2]).transformDirection(mesh.matrixWorld).toArray();
        return c;
      };
      const added: Record<string, number[]> = Object.fromEntries(names.map((k) => [k, []]));
      for (let i = 0; i + 2 < count; i += 3) {
        const ids = [0, 1, 2].map((j) => (g.index ? g.index.getX(i + j) : i + j)), [a, b, c] = ids.map(world);
        if (Math.max(a[0], b[0], c[0]) < EDGE - WIDTH || Math.min(a[2], b[2], c[2]) < FRONT) continue;
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const nz = u[0] * w[1] - u[1] * w[0];
        if (nz < 0.9 * Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], nz) || nz <= 0) continue;
        const poly = clip(ids.map(corner), EDGE - WIDTH).reverse();
        for (let k = 1; k + 1 < poly.length; k++) {
          for (const q of [poly[0], poly[k], poly[k + 1]]) {
            for (const n of names) {
              const r = [...q[n]];
              if (n === 'position') { r[0] = 2 * EDGE - r[0] - LAP; r[2] -= BACK; }
              if (n === 'normal') r[0] = -r[0];
              added[n].push(...r);
            }
          }
        }
      }
      if (!added.position.length) continue;
      const strip = new THREE.BufferGeometry();
      for (const n of names) strip.setAttribute(n, new THREE.Float32BufferAttribute(added[n], g.attributes[n].itemSize));
      const m = new THREE.Mesh(strip, mesh.material);
      m.name = 'east_joint';
      scene.add(m);
    }
  },
};
export default fix;
