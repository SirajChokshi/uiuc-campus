import { passes } from '../../../core/hillclimb/walkin-way.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import '../../audio/api.ts';

const HARD = 5.2;
const SQUARE = 0.85;
const LEFT = 0.3;
const HOLD = 0.36, FIRM = 0.16;
const REST = 1;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const MASK = groups(GROUP.player, GROUP.static | GROUP.vehicle | GROUP.prop);
const SOFT = /hedge|shrub|bush|foliage|plant|cone|(^|_)net|water|leaves/i;

interface Runner { feet: V3; vel: V3; grounded: boolean; collider: RAPIER.Collider; rigid: RAPIER.RigidBody; assist: boolean; glide: boolean; brush: boolean }
interface Gait { reset(): void }
interface Wish { x: number; z: number; speed: number }
export interface Doorway { ahead(f: V3, ux: number, uz: number): number; limit(gap: number): number; bump(): boolean; cut(): void }

export class Rebound {
  private physics: Physics;
  private body: Runner;
  private chest = new RAPIER.Capsule(0.15, 0.25);
  private x = 0;
  private z = 0;
  private vx = 0;
  private vz = 0;
  private made = 0;
  private t = -1;
  private rest = 0;
  private bx = 0;
  private bz = 0;
  private kick = 0;
  readonly at: V3 = { x: 0, y: 0, z: 0 };
  force = 0;
  began = false;
  cut = false;
  door: Doorway | null = null;
  private pulled = Infinity;

  constructor(physics: Physics, body: Runner) { this.physics = physics; this.body = body; }

  get holding() { return this.t >= 0; }

  step(on: boolean, wish: Wish, gait: Gait, dt: number) {
    const b = this.body, f = b.feet, v = b.vel;
    this.began = this.cut = false;
    const mx = (f.x - this.x) / dt, mz = (f.z - this.z) / dt, got = Math.hypot(mx, mz);
    const asked = Math.hypot(this.vx, this.vz);
    this.x = f.x; this.z = f.z;
    this.rest -= dt;
    on &&= b.grounded && got < 20 && !passes(this.physics);
    if (this.t >= 0) {
      this.t += dt;
      const away = wish.speed > 0 && wish.x * this.bx + wish.z * this.bz > -0.3;
      if (!on) this.t = -1;
      else if (away && this.t > FIRM) { this.t = -1; this.cut = true; }
      else if (this.t >= HOLD) this.t = -1;
      if (this.t < 0 && on) { v.x = v.z = 0; gait.reset(); }
    } else if (on && this.rest <= 0 && asked > HARD && this.made > HARD && got < asked * LEFT && b.assist) {
      if (this.strike(this.vx / asked, this.vz / asked, this.made) && !((this.door?.ahead(f, this.vx / asked, this.vz / asked) ?? -1) >= 0)) { this.t = 0; this.rest = REST; this.began = true; }
    }
    let pulled = Infinity;
    if (on && this.door && this.t < 0 && b.assist) {
      const sp = Math.hypot(v.x, v.z);
      if (sp > this.door.limit(0)) {
        const gap = this.door.ahead(f, v.x / sp, v.z / sp), most = gap < 0 ? sp : this.door.limit(gap);
        if (most < sp) { pulled = Math.max(most, Math.min(sp, this.pulled) - 30 * dt); v.x *= pulled / sp; v.z *= pulled / sp; }
      }
    }
    this.pulled = pulled;
    this.made = asked > 0 ? Math.max(got, this.made - 30 * dt) : 0;
    if (this.t >= 0) {
      gait.reset();
      const k = this.kick * Math.max(0, 1 - this.t / (HOLD * 0.8));
      v.x = this.bx * k; v.z = this.bz * k;
      b.assist = b.glide = b.brush = false;
      this.vx = this.vz = this.made = 0;
      return;
    }
    this.vx = on ? v.x : 0; this.vz = on ? v.z : 0;
  }

  private strike(ux: number, uz: number, speed: number) {
    const f = this.body.feet, o = { x: f.x - ux * 0.1, y: f.y + 1.3, z: f.z - uz * 0.1 };
    const h = this.physics.world.castShape(o, ID, { x: ux, y: 0, z: uz }, this.chest, 0, 0.35, true, NO_SENSORS, MASK, this.body.collider);
    if (!h || h.time_of_impact <= 0) return false;
    const c = h.collider, parent = c.parent();
    if (SOFT.test(this.physics.tagOf(c)?.kind ?? '')) return false;
    if (parent && !parent.isFixed()) {
      const l = parent.linvel();
      if (Math.hypot(l.x, l.z) > 1.5 || (parent.isDynamic() && parent.mass() < 200)) return false;
    }
    let nx = h.normal1.x, nz = h.normal1.z;
    const l = Math.hypot(nx, nz);
    if (l < 0.7) return false;
    nx /= l; nz /= l;
    if (nx * ux + nz * uz > 0) { nx = -nx; nz = -nz; }
    if (-(nx * ux + nz * uz) < SQUARE) return false;
    this.force = Math.min(1, Math.max(0.3, (speed - HARD) / 2.3));
    this.bx = nx; this.bz = nz;
    this.kick = 1.6 + 1.2 * this.force;
    this.at.x = f.x - nx * 0.3; this.at.y = f.y + 1.3; this.at.z = f.z - nz * 0.3;
    return true;
  }
}

const rebounds = new WeakMap<Runner, Rebound>();

function reboundOf(ctx: Ctx, body: Runner) {
  let r = rebounds.get(body);
  if (!r) rebounds.set(body, r = new Rebound(ctx.physics, body));
  return r;
}

export function mindDoors(ctx: Ctx, body: Runner, door: Doorway) { reboundOf(ctx, body).door = door; }

export function rebound(ctx: Ctx, body: Runner, c: Character, gait: Gait, wish: Wish, on: boolean, player: { shake(k: number): void }, dt: number) {
  const r = reboundOf(ctx, body);
  r.step(on, wish, gait, dt);
  if (r.cut) { r.door?.cut(); c.oneShot?.(null); }
  if (!r.began) return;
  if (!r.door?.bump() && !c.oneShot?.('wobble_back', { seconds: 0.55, upper: false })) c.oneShot?.('stagger', { seconds: 0.5, upper: false });
  c.impact?.(r.at, 0.5 + 0.5 * r.force);
  ctx.services.audio?.play('impact_soft', { at: { ...r.at }, volume: 0.4 + 0.4 * r.force, pitch: 0.85 });
  player.shake(0.12 + 0.13 * r.force);
}
