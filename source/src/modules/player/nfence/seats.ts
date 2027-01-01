import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const SEATS = new Set(['bench', 'picnic', 'lawn_chair', 'cafe_table', 'debris']);
const LIP = 0.25;
const REACH = 0.6;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const MASK = groups(GROUP.player, GROUP.static | GROUP.resting);
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

export class Seats {
  private physics: Physics;
  private cc: RAPIER.KinematicCharacterController;
  private shin = new RAPIER.Cylinder(0.15, 0.5);
  private low = new RAPIER.Cylinder(0.87, 0.28);
  private at = { x: 0, y: 0, z: 0 };
  private feet = 0;
  private held = false;
  private was = false;

  constructor(physics: Physics, cc: RAPIER.KinematicCharacterController) { this.physics = physics; this.cc = cc; }

  bars(c: RAPIER.Collider, y: number) {
    const kind = this.physics.tagOf(c)?.kind;
    if (!kind || !SEATS.has(kind) || c.parent()) return false;
    const type = c.shapeType();
    const half = type === RAPIER.ShapeType.Cuboid ? (c.halfExtents()?.y ?? 0) : type === RAPIER.ShapeType.Cylinder ? c.halfHeight() : 0;
    const rise = c.translation().y + half - y;
    return rise > LIP && rise < REACH;
  }

  private see = (c: RAPIER.Collider) => !(this.held = this.bars(c, this.feet));

  hold(f: V3, dx: number, dz: number, on: boolean, step: number, width: number) {
    const len = Math.hypot(dx, dz);
    let held = false;
    if (on && len > 1e-5) {
      const k = (len + 0.1) / len;
      this.at.x = f.x + dx * k; this.at.y = f.y + 0.3; this.at.z = f.z + dz * k;
      this.feet = f.y; this.held = false;
      this.physics.world.intersectionsWithShape(this.at, ID, this.shin, this.see, NO_SENSORS, MASK);
      held = this.held;
    } else if (on) held = this.was;
    if (held !== this.was) { this.was = held; this.cc.enableAutostep(held ? LIP : step, width, false); }
  }

  reach(torso: RAPIER.Shape): RAPIER.Shape { return this.was ? this.low : torso; }

  reset() { this.was = false; }
}
