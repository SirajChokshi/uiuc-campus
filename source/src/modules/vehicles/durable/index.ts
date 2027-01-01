import type { Events } from '../../../core/events.ts';
import { RAPIER, type Physics } from '../../../core/physics.ts';
import { meet, type Slab } from '../impact/boxes.ts';
import type { Car } from '../vehicle.ts';
import { feelOf, Follow, setFeel } from './feel.ts';
import { Aftermath, carHit, costOf, driverCost, fixedHit, giveOf, noteWorn, type Give, type Hit } from './rules.ts';
import { Verdict } from './gate.ts';
import { Harder } from './harder.ts';

type Vec = { vx: number; vz: number };
interface Shared { a: Vec; b: Vec; at: { nx: number; nz: number } }

const slab = (v: Car): Slab => {
  const p = v.chassis ? v.cur : v.position;
  return { x: p.x, z: p.z, fx: -Math.sin(v.yaw), fz: -Math.cos(v.yaw), hw: v.spec.w / 2, hl: v.spec.l / 2 };
};
const motion = (v: Car): Vec => (v.chassis ? { vx: v.chassis.preVel.x, vz: v.chassis.preVel.z } : { vx: -Math.sin(v.yaw) * v.speed, vz: -Math.cos(v.yaw) * v.speed });

export class Durability {
  private verdict: Verdict;
  private physics: Physics;
  private hurt: (v: Car, loss: number) => void;
  private past = new Aftermath();
  private follow = new Follow();
  private harder = new Harder();
  harm = 0;
  harsh: (v: Car) => boolean = () => false;
  harshCost: (cost: number, h: Hit) => number = (cost) => cost;
  finish: (due: number, health: number) => number = (due) => due;

  constructor(physics: Physics, hurt: (v: Car, loss: number) => void, events?: Events) { this.physics = physics; this.verdict = new Verdict(events); this.hurt = this.verdict.watch(hurt); }

  forget() { this.past = new Aftermath(); }

  covers(v: Car) { return v.driver === 'player' && !v.spec.two; }

  throwing(v: Car) { return this.verdict.throwing(v); }

  outweighs(v: Car, dv: number, px: number, pz: number, now: number) {
    const pre = v.chassis!.preVel;
    return (this.verdict.harder = this.covers(v) && this.harder.outweighs(v, now, dv, pre.x, pre.z, px, pz));
  }

  note(v: Car, o: Car | undefined, dv: number, now: number) {
    if (this.covers(v)) this.harder.note(v, now, dv);
    else if (o && this.covers(o)) this.harder.note(o, now, dv);
  }

  weigh(car: Car, striker: Car, struck: Car | undefined, collider: RAPIER.Collider, px: number, pz: number, taken: number | null, blow: Shared | null, now: number) {
    const s = car === striker ? 1 : -1, dv = Math.hypot(px, pz);
    const by = car === striker ? struck : striker, pre = car.chassis!.preVel;
    const lost = Math.max(0, Math.hypot(pre.x, pre.z) - Math.hypot(pre.x + px * s, pre.z + pz * s));
    let hit: Hit, fx: number, fz: number;
    const seen = this.past.mark(car, now);
    if (by) {
      const me = blow ? (s > 0 ? blow.a : blow.b) : motion(car), them = blow ? (s > 0 ? blow.b : blow.a) : motion(by);
      const at = blow?.at ?? meet(slab(striker), slab(struck!), px, pz);
      const rx = me.vx - them.vx, rz = me.vz - them.vz;
      let nx = at.nx * s, nz = at.nz * s;
      if (!blow && dv > 0 && (nx * px + nz * pz) * s < dv * 0.5) { nx = (px * s) / dv; nz = (pz * s) / dv; }
      fx = nx; fz = nz;
      hit = carHit(taken, dv, Math.max(0, -(rx * nx + rz * nz)), rx * nz - rz * nx, by.spec.mass / (by.spec.mass + car.spec.mass), !!by.spec.two, lost);
    } else {
      const l = dv || 1, [nx, nz] = this.face(car.body!, collider, px / l, pz / l);
      fx = nx; fz = nz;
      hit = fixedHit(this.give(collider), dv, -(pre.x * nx + pre.z * nz), pre.x * nz - pre.z * nx, lost);
    }
    const usual = costOf(hit, car.spec.tough), harsh = this.harsh(car), cost = harsh ? this.harshCost(usual, hit) : usual;
    const due = this.past.charge(car, now, cost, driverCost(hit));
    if (harsh) due.cost = this.finish(due.cost, car.health);
    this.harm = due.harm;
    this.verdict.set(car, hit, seen(cost), due.cost, taken ?? dv, fx, fz);
    const was = car.health;
    this.hurt(car, due.cost);
    noteWorn(car, was - car.health);
    setFeel(feelOf(car, hit, this.follow.share(car, now, usual), car.health));
  }

  fell(car: Car, cost: number, now: number) {
    if (this.covers(car)) this.hurt(car, this.past.charge(car, now, cost).cost);
  }

  private give(c: RAPIER.Collider): Give {
    const kind = this.physics.tagOf(c)?.kind, body = c.parent(), T = RAPIER.ShapeType, t = c.shapeType();
    const box = t === T.Cuboid || t === T.RoundCuboid ? c.halfExtents() : null;
    const thin = t === T.Cylinder || t === T.Capsule ? c.radius() < 0.11 : !!box && Math.max(box.x, box.z) < 0.11;
    const loose = !!body?.isDynamic() && body.mass() < 500;
    return giveOf(kind, thin && kind !== 'signal', loose);
  }

  private face(b: RAPIER.RigidBody, c: RAPIER.Collider, fx: number, fz: number): [number, number] {
    let best = 0.3, out: [number, number] = [fx, fz];
    for (let i = 0; i < b.numColliders(); i++) this.physics.world.contactPair(b.collider(i), c, (m, flipped) => {
      if (!m.numContacts()) return;
      const n = m.normal(), l = Math.hypot(n.x, n.z);
      if (Math.abs(n.y) > 0.7 || l < 0.5) return;
      const k = (flipped ? 1 : -1) / l, agree = (n.x * fx + n.z * fz) * k;
      if (agree > best) { best = agree; out = [n.x * k, n.z * k]; }
    });
    return out;
  }
}
