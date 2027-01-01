
import { RAPIER, type V3 } from '../../../core/physics.ts';
import type { Cast } from './walkin-cam-gate.ts';

export interface Soup { v: Float32Array; i: Uint32Array; boxes: readonly { c: V3; s: V3; yaw: number }[] }

const ID = { x: 0, y: 0, z: 0, w: 1 };
const REACH = 14;

export function crop(v: Float32Array, i: Uint32Array, at: V3, r = REACH) {
  const map = new Map<number, number>(), vs: number[] = [], is: number[] = [];
  const x0 = at.x - r, x1 = at.x + r, z0 = at.z - r, z1 = at.z + r, y0 = at.y - 2, y1 = at.y + 6;
  for (let k = 0; k + 2 < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    if ((v[a] < x0 && v[b] < x0 && v[c] < x0) || (v[a] > x1 && v[b] > x1 && v[c] > x1)) continue;
    if ((v[a + 2] < z0 && v[b + 2] < z0 && v[c + 2] < z0) || (v[a + 2] > z1 && v[b + 2] > z1 && v[c + 2] > z1)) continue;
    if ((v[a + 1] < y0 && v[b + 1] < y0 && v[c + 1] < y0) || (v[a + 1] > y1 && v[b + 1] > y1 && v[c + 1] > y1)) continue;
    for (let j = 0; j < 3; j++) {
      const n = i[k + j];
      let m = map.get(n);
      if (m === undefined) { m = vs.length / 3; map.set(n, m); vs.push(v[n * 3], v[n * 3 + 1], v[n * 3 + 2]); }
      is.push(m);
    }
  }
  return { v: new Float32Array(vs), i: new Uint32Array(is) };
}

export class Probe {
  private world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  private ball = new RAPIER.Ball(0.15);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  constructor(soup: Soup, at: V3) {
    const { v, i } = crop(soup.v, soup.i, at);
    if (i.length) this.world.createCollider(RAPIER.ColliderDesc.trimesh(v, i));
    for (const b of soup.boxes) {
      if (Math.abs(b.c.x - at.x) > REACH + 2 || Math.abs(b.c.z - at.z) > REACH + 2) continue;
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(b.s.x / 2, b.s.y / 2, b.s.z / 2).setTranslation(b.c.x, b.c.y, b.c.z).setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }));
    }
    this.world.step();
  }

  clear: Cast = (from, dir, dist) => dist <= 1e-4 ? dist : this.world.castShape(from, ID, dir, this.ball, 0, dist, false)?.time_of_impact ?? dist;

  sight: Cast = (from, dir, dist) => {
    const r = this.ray; r.origin.x = from.x; r.origin.y = from.y; r.origin.z = from.z; r.dir.x = dir.x; r.dir.y = dir.y; r.dir.z = dir.z;
    return this.world.castRay(r, dist, true)?.timeOfImpact ?? dist;
  };

  free() { this.world.free(); }
}
