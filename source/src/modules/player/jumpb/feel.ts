import { sunk } from '../sunk-floor.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import { fixtureAhead } from '../njump/perch.ts';
import type { RailTops } from '../njump/rail-top.ts';
import { below } from '../../interiors/hillclimb/walkin-dh-ground-body.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const FIXED = GROUP.ground | GROUP.static | GROUP.prop;
const SOLID = groups(GROUP.player, FIXED);
const R = 0.08;

export interface Feel {
  face(x: number, y0: number, y1: number, z: number, dx: number, dz: number, far: number): number;
  lip(x: number, top: number, z: number, depth: number): number;
  vehicle(x: number, y: number, z: number): boolean;
  fixture?(f: V3, dx: number, dz: number, at: number, over: number): boolean;
}

interface Owner { collider: RAPIER.Collider; underground: boolean; ledges?: { on: boolean }; railTops?: RailTops }

export class Feeler implements Feel {
  private physics: Physics;
  private owner: Owner;
  private ball = new RAPIER.Ball(R);
  private wide = new RAPIER.Ball(0.2);
  private at = { x: 0, y: 0, z: 0 };
  private dir = { x: 0, y: 0, z: 0 };
  private skip = (c: RAPIER.Collider) => c !== this.physics.ground && !(c.collisionGroups() >>> 16 === GROUP.ground && (below(this.physics) || sunk(this.physics))) && !c.parent()?.isDynamic();
  private still = (c: RAPIER.Collider) => !c.parent()?.isDynamic();

  constructor(physics: Physics, owner: Owner) { this.physics = physics; this.owner = owner; }

  private cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) {
    const a = this.at, d = this.dir;
    a.x = x; a.y = y; a.z = z; d.x = dx; d.y = dy; d.z = dz;
    const h = this.physics.world.castShape(a, ID, d, this.ball, 0, far, true, NO_SENSORS, SOLID, this.owner.collider, undefined, this.owner.underground ? this.skip : this.still);
    return h ? h.time_of_impact : Infinity;
  }

  face(x: number, y0: number, y1: number, z: number, dx: number, dz: number, far: number) {
    let best = Infinity;
    const span = Math.max(0, y1 - y0 - 2 * R), n = Math.ceil(span / 0.2);
    for (let i = 0; i <= n; i++) {
      const y = y0 + R + (n ? (span * i) / n : 0);
      const t = this.cast(x, y, z, dx, 0, dz, Math.min(far, best));
      if (t < Infinity && t + R < best) best = t + R;
    }
    return best;
  }

  lip(x: number, top: number, z: number, depth: number) {
    const t = this.cast(x, top + R, z, 0, -1, 0, depth);
    return t === Infinity ? -Infinity : top - t;
  }

  fixture(f: V3, dx: number, dz: number, at: number, over: number) {
    if (fixtureAhead(this.physics, f, dx, dz, at, over)) return true;
    const o = this.owner;
    if (!o.ledges?.on || !o.railTops) return false;
    for (const d of [0.03, 0.1, 0.2]) if (o.railTops.top(f.x + dx * (at + d), f.y + over, f.z + dz * (at + d), 0.2)) return true;
    return !!o.railTops.ahead(f, dx * (at + 0.1), dz * (at + 0.1), f.y);
  }

  vehicle(x: number, y: number, z: number) {
    const a = this.at; a.x = x; a.y = y; a.z = z;
    return !!this.physics.world.intersectionWithShape(a, ID, this.wide, NO_SENSORS, groups(GROUP.player, GROUP.vehicle), this.owner.collider, undefined,
      (c) => (c.collisionGroups() >>> 16) !== GROUP.all);
  }
}
