
import { GROUP, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Cast } from './walkin-cam-gate.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 }, STILL = { x: 0, y: 0, z: 0 };
const REACH = 8;

export class Ghosts {
  private list: RAPIER.Collider[] = [];
  private seen: RAPIER.Collider[] | null = null;
  private ball = new RAPIER.Ball(0.15);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  private box = new RAPIER.Cuboid(REACH, 2.5, REACH);
  private o: V3 = { x: 0, y: 0, z: 0 };

  get count() { return this.list.length; }
  drop() { this.list.length = 0; this.seen = null; }

  private outdoor(ph: Physics, c: RAPIER.Collider, blocks: (c: RAPIER.Collider) => boolean) {
    const kind = ph.tagOf(c)?.kind;
    return !!kind && !kind.startsWith('interior') && !!((c.collisionGroups() >>> 16) & GROUP.static) && !c.isSensor() && !c.parent() && blocks(c);
  }

  watch(ph: Physics, at: V3, blocks: (c: RAPIER.Collider) => boolean) {
    const seen: RAPIER.Collider[] = (this.seen = []);
    ph.world.collidersWithAabbIntersectingAabb({ x: at.x, y: at.y + 2, z: at.z }, { x: REACH, y: 2.5, z: REACH }, (c) => {
      if (c.isEnabled() && this.outdoor(ph, c, blocks)) seen.push(c);
      return true;
    });
  }

  gather(ph: Physics, at: V3, blocks: (c: RAPIER.Collider) => boolean) {
    this.list.length = 0;
    if (this.seen) {
      for (const c of this.seen) if (c.isValid() && !c.isEnabled()) this.list.push(c);
      this.seen = null;
      return;
    }
    const c0 = { x: at.x, y: at.y + 2, z: at.z };
    ph.world.forEachCollider((c) => {
      if (!c.isEnabled() && this.outdoor(ph, c, blocks) && c.intersectsShape(this.box, c0, ID)) this.list.push(c);
    });
  }

  clear: Cast = (from, dir, dist) => {
    let best = dist;
    for (const c of this.list) {
      if (!c.isValid() || c.isEnabled()) continue;
      const h = c.castShape(STILL, this.ball, from, ID, dir, 0, best, false);
      if (h && h.time_of_impact < best) best = h.time_of_impact;
    }
    return best;
  };

  sight: Cast = (from, dir, dist) => {
    const r = this.ray; r.origin.x = from.x; r.origin.y = from.y; r.origin.z = from.z; r.dir.x = dir.x; r.dir.y = dir.y; r.dir.z = dir.z;
    let best = dist;
    for (const c of this.list) {
      if (!c.isValid() || c.isEnabled()) continue;
      const t = c.castRay(r, best, true);
      if (t >= 0 && t < best) best = t;
    }
    return best;
  };

  spared(from: V3, dir: V3, dist: number, gone: (x: number, y: number, z: number) => boolean) {
    if (!this.list.length) return dist;
    let t = 0;
    for (let i = 0; i < 4; i++) {
      const o = this.o; o.x = from.x + dir.x * t; o.y = from.y + dir.y * t; o.z = from.z + dir.z * t;
      const r = this.clear(o, dir, dist - t);
      if (r >= dist - t) return dist;
      const hit = t + r, m = hit + 0.15;
      if (!gone(from.x + dir.x * m, from.y + dir.y * m, from.z + dir.z * m)) return hit;
      t = m + 0.2;
      if (t >= dist) return dist;
    }
    return dist;
  }
}
