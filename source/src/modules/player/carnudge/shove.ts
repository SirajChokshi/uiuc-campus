import { GROUP, groups, RAPIER, type V3 } from '../../../core/physics.ts';

const FOOTING = groups(GROUP.player);
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

export class Shove {
  private cc: RAPIER.KinematicCharacterController;
  private collider: RAPIER.Collider;
  private hit = new RAPIER.CharacterCollision();
  private by: V3 = { x: 0, y: 0, z: 0 };

  constructor(cc: RAPIER.KinematicCharacterController, collider: RAPIER.Collider, mass: number) {
    this.cc = cc; this.collider = collider;
    collider.setSolverGroups(FOOTING);
    cc.setApplyImpulsesToDynamicBodies(false);
    cc.setCharacterMass(mass);
  }

  compute(dx: number, dy: number, dz: number, filter: number, pred?: (c: RAPIER.Collider) => boolean) {
    const cc = this.cc, by = this.by;
    by.x = dx; by.y = dy; by.z = dz;
    cc.computeColliderMovement(this.collider, by, NO_SENSORS, filter, pred);
    if (!this.shoves()) return;
    cc.setApplyImpulsesToDynamicBodies(true);
    cc.computeColliderMovement(this.collider, by, NO_SENSORS, filter, pred);
    cc.setApplyImpulsesToDynamicBodies(false);
  }

  private shoves() {
    let any = false;
    for (let i = 0, n = this.cc.numComputedCollisions(); i < n; i++) {
      const c = this.cc.computedCollision(i, this.hit)?.collider;
      if (!c?.parent()?.isDynamic()) continue;
      if (!(c.solverGroups() & GROUP.player)) return false;
      any = true;
    }
    return any;
  }
}
