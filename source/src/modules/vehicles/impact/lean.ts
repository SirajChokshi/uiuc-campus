import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Vehicle } from '../api.ts';
import type { Controls } from '../chassis.ts';
import type { Car } from '../vehicle.ts';
import { give, isLight } from './anchor.ts';
import { slabOf } from './touch.ts';

const LEAN = 0.15;
const CREEP = 3, ROLL = 8;
const EASED = 0.15;

const nrm = { x: 0, y: 0, z: 0 };
const upright = (q: { x: number; z: number }) => 1 - 2 * (q.x * q.x + q.z * q.z) > 0.8;

export function pushable(v: Car, o: Car) {
  return o !== v && o.alive && o.driver === 'none' && !o.kinematic && !isLight(o.spec) && !o.trailer
    && o.owner !== 'activities' && !(o as Vehicle).giveWay && give(v.spec.mass, o.spec.mass) >= 1
    && upright(o.chassis ? o.curQ : o.object.quaternion);
}

export class Leaning {
  private p: Physics;
  private held = 0;
  private by: Car | null = null;
  private hull!: RAPIER.Collider;
  private fx = 0; private fz = 0;
  private found: Car | null = null;
  private best = 0; private score = 0;
  private on: Car | null = null; private grace = 0;
  private eased: Controls = { throttle: 0, steer: 0, brake: 0, handbrake: false, boost: false };

  constructor(p: Physics) { this.p = p; }

  sense(v: Car | null, dt: number): Car | null {
    if (this.on && (this.grace -= dt) <= 0) this.on = null;
    const c = v?.chassis, k = v?.ctl, gas = k?.throttle ?? 0;
    if (!v || !k || !c || !v.body || isLight(v.spec) || c.dead || k.handbrake || Math.abs(gas) < 0.3 || Math.abs(c.speed) > (this.on ? ROLL : CREEP) || c.grounded < 2 || !upright(v.curQ)) {
      this.held = 0;
      return null;
    }
    const a = slabOf(v), s = Math.sign(gas);
    this.by = v; this.fx = a.fx * s; this.fz = a.fz * s; this.found = null; this.best = 0.35;
    for (let i = 0; i < v.body.numColliders(); i++) this.p.world.contactPairsWith((this.hull = v.body.collider(i)), this.pair);
    this.by = null;
    const o = this.found as Car | null;
    this.found = null;
    if (!o) { this.held = 0; return null; }
    if ((this.held += dt) < LEAN && o !== this.on) return null;
    this.on = o; this.grace = 0.3;
    return o;
  }

  ease(v: Car, k: Controls): Controls {
    if (v !== this.on || v.driver !== 'none' || k.brake <= EASED) return k;
    Object.assign(this.eased, k);
    this.eased.brake = EASED;
    return this.eased;
  }

  private pair = (col: RAPIER.Collider) => {
    if (!((col.collisionGroups() >>> 16) & GROUP.vehicle)) return;
    const tag = this.p.tagOf(col), o = tag?.kind === 'vehicle' ? (tag.ref as Car | undefined) : undefined;
    if (!o || !pushable(this.by!, o)) return;
    this.score = this.best;
    this.p.world.contactPair(this.hull, col, this.take);
    if (this.score > this.best) { this.best = this.score; this.found = o; }
  };

  private take = (m: RAPIER.TempContactManifold, flipped: boolean) => {
    const n = m.normal(nrm), l = Math.hypot(n.x, n.z);
    if (Math.abs(n.y) > 0.6 || l < 0.5) return;
    const into = ((n.x * this.fx + n.z * this.fz) * (flipped ? -1 : 1)) / l;
    if (into <= this.score) return;
    for (let i = 0; i < m.numContacts(); i++) if (m.contactDist(i) < 0.05) { this.score = into; return; }
  };
}
