import { GROUP, groups, RAPIER, type Physics, type Tag, type V3 } from '../../../core/physics.ts';
import { seatAhead } from '../../../core/seat-keep.ts';
import { monument } from './monuments.ts';
import { isRail, kindOf, shopFurniture } from './rails.ts';
import { twoWheeler } from './twowheel.ts';
import { furnAhead } from '../../../core/furn-keep.ts';

const FIXTURE = /\bbin\b|trash|recycling|signal|statue|sculpture|artwork|pole|lamp|phone|sign|board|kiosk|flag|hydrant|bollard|drinking|mailbox|charger|repair|crossbuck|fountain|^meter$|^tree$/i;
const FURNITURE = /bench|seat|rack|table|picnic|hedge|bus_stop|bike|cart|cabinet|newsbox|chair/i;

const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const FILTER = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop);
const FIXED = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop | GROUP.vehicle);
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
const probe = new RAPIER.Ball(0.1);
const torso = new RAPIER.Capsule(0.5, 0.25);

const known = new Map<string, number>();
function classOf(physics: Physics, c: RAPIER.Collider) {
  if (monument(physics, c)) return 2;
  const t: Tag | undefined = physics.tagOf(c);
  if (twoWheeler(t)) return 2;
  if (shopFurniture(t, c)) return 1;
  const k = kindOf(t);
  let n = known.get(k);
  if (n === undefined) known.set(k, (n = !k ? 0 : FIXTURE.test(k) ? 2 : FURNITURE.test(k) || isRail(k) ? 1 : 0));
  return n;
}

export function fixtureAhead(physics: Physics, f: V3, dx: number, dz: number, at: number, over: number) {
  if (seatAhead(physics, f, dx, dz, at, over)) return true;
  for (const d of [at + 0.05, at + 0.25]) {
    if (furnAhead(physics, f, dx, dz, d, over)) return true;
    const h = physics.world.castShape({ x: f.x + dx * d, y: f.y + over + 0.3, z: f.z + dz * d }, ID, DOWN, probe, 0, 0.5, true, NO_SENSORS, FIXED);
    if (h) return classOf(physics, h.collider) === 2;
  }
  return false;
}

interface Walker { feet: V3; vel: V3; grounded: boolean; floor: RAPIER.Collider | null; collider: RAPIER.Collider }

const PACE = 2.6, REACH = 1.6, LEAST = 0.45, MOST = 2.5;

class StepOff {
  private physics: Physics;
  private on: RAPIER.Collider | null = null;
  private dx = 0;
  private dz = 0;
  private left = 0;
  private leaving = false;

  constructor(physics: Physics) { this.physics = physics; }

  private under(b: Walker, x: number, y: number, z: number, depth: number) {
    ray.origin = { x, y, z };
    const h = this.physics.world.castRayAndGetNormal(ray, depth, true, NO_SENSORS, FILTER, b.collider);
    return h && h.timeOfImpact > 0 ? h : null;
  }

  private way(b: Walker, ux: number, uz: number) {
    const f = b.feet, w = this.physics.world;
    const wall = w.castShape({ x: f.x, y: f.y + 0.95, z: f.z }, ID, { x: ux, y: 0, z: uz }, torso, 0, REACH + 0.4, true, NO_SENSORS, FILTER, b.collider);
    const room = wall ? wall.time_of_impact : REACH + 0.4;
    for (let d = 0.1; d <= REACH && d + 0.4 <= room; d += 0.15) {
      const edge = this.under(b, f.x + ux * d, f.y + 0.3, f.z + uz * d, MOST + 0.3);
      if (!edge || edge.timeOfImpact < 0.1) return Infinity;
      if (edge.timeOfImpact - 0.3 < LEAST) continue;
      const e = d + 0.4, x = f.x + ux * e, z = f.z + uz * e;
      const h = this.under(b, x, f.y + 0.3, z, MOST + 0.3);
      if (!h) return Infinity;
      const drop = h.timeOfImpact - 0.3;
      if (drop < LEAST) return Infinity;
      if (Math.abs(h.normal.y) < 0.7 || classOf(this.physics, h.collider)) return Infinity;
      if (w.intersectionWithShape({ x, y: f.y - drop + 0.95, z }, ID, torso, NO_SENSORS, FILTER, b.collider)) return Infinity;
      return d;
    }
    return Infinity;
  }

  private choose(b: Walker) {
    const v = b.vel, sp = Math.hypot(v.x, v.z), a0 = sp > 0.3 ? Math.atan2(v.z, v.x) : 0;
    let best = Infinity;
    for (let i = 0; i < 12; i++) {
      const a = a0 + (i * Math.PI) / 6, ux = Math.cos(a), uz = Math.sin(a), d = this.way(b, ux, uz);
      const cost = d + (sp > 0.3 ? (1 - Math.cos(a - a0)) * 1.2 : 0);
      if (cost < best) { best = cost; this.dx = ux; this.dz = uz; }
    }
    return best < Infinity;
  }

  step(b: Walker, on: boolean) {
    const v = b.vel;
    if (!on) { this.on = null; this.leaving = false; return; }
    if (!b.grounded) {
      if (this.leaving && v.y > 0) this.leaving = false;
      if (this.leaving) { const pace = Math.max(PACE, v.x * this.dx + v.z * this.dz); v.x = this.dx * pace; v.z = this.dz * pace; }
      this.on = null;
      return;
    }
    const c = b.floor;
    if (!c || !c.isValid() || c === this.physics.ground || !classOf(this.physics, c)) { this.on = null; this.leaving = false; return; }
    if (c !== this.on || --this.left < 0) {
      const held = c === this.on && this.leaving;
      this.on = c;
      this.leaving = !held && this.choose(b);
      this.left = 60;
    }
    if (!this.leaving) return;
    const along = v.x * this.dx + v.z * this.dz, pace = Math.max(PACE, along);
    v.x = this.dx * pace; v.z = this.dz * pace;
  }
}

const offs = new WeakMap<Walker, StepOff>();

export function stepOff(physics: Physics, b: Walker, on: boolean) {
  let s = offs.get(b);
  if (!s) offs.set(b, (s = new StepOff(physics)));
  s.step(b, on);
}
