import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';

const UNDER = GROUP.vehicle | GROUP.static | GROUP.prop | GROUP.ground;

export class Beached {
  private p: Physics;
  private b: RAPIER.RigidBody;
  private t = 0;
  private on = false;
  private n = { x: 0, y: 0, z: 0 };

  constructor(p: Physics, b: RAPIER.RigidBody) { this.p = p; this.b = b; }

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    if (this.on || !m.numContacts()) return;
    if (m.normal(this.n).y * (flipped ? 1 : -1) > 0.4) this.on = true;
  };
  private pair = (o: RAPIER.Collider) => {
    if (!this.on && (o.collisionGroups() >>> 16) & UNDER) this.p.world.contactPair(this.b.collider(0), o, this.take);
  };

  step(wheels: number, vy: number, dt: number) {
    if (wheels > 0 || Math.abs(vy) > 1.5) { this.t = 0; return false; }
    this.on = false;
    this.p.world.contactPairsWith(this.b.collider(0), this.pair);
    this.t = this.on ? Math.min(0.3, this.t + dt) : Math.max(0, this.t - dt);
    return this.t > 0.15;
  }
}
