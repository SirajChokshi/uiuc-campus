import { squeezeOut } from '../ncarin1/squeeze.ts';
import { mayHarm } from '../../../core/peaceful-vehicles.ts';
import { OncePerPass, stumbleFor, type Stumble } from '../move-stumble/stumble.ts';
import type { Impact } from '../moves/impact.ts';
import { wrapAngle } from '../../../core/geo.ts';
import { harmAllowed } from '../peaceful-harm/block.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import { HARD_FROM, carryLeft, otherSide, chooseWay, clipsFor, contact, forceOf, planFor, pushOf, slideLeft, type Contact, type Plan, type Way } from './choice.ts';

export { brush } from './choice.ts';

const TURN = 3;

interface Bump {
  car: Vehicle; way: Way; knock: boolean; plan: Plan;
  dx: number; dz: number; ox: number; oz: number; push: number;
  t: number; rises: number; ends: number; free: number; lands: number;
  clip: Anim; rise: Anim; shown: Anim | null;
  from: number; turn: number;
  keep: number; lastX: number; lastZ: number; lastV: number;
  aside: number;
  stumble: Stumble | null;
}

export class Bumps {
  private ctx: Ctx; private body: Body; private c: Character;
  private now: Bump | null = null;
  private once = new OncePerPass();
  yaw = 0; dx = 0; dz = 0;

  constructor(ctx: Ctx, body: Body, c: Character) { this.ctx = ctx; this.body = body; this.c = c; }

  get way() { return this.now?.way ?? null; }
  get knocked() { return !!this.now?.knock; }

  private room(k: Contact) {
    const f = this.body.feet, o = this.ctx.physics?.raycast({ x: f.x, y: f.y + 0.6, z: f.z }, { x: k.ox, y: 0, z: k.oz }, 4, GROUP.static);
    return o ? o.dist : 4;
  }

  private length(a: Anim) { return this.ctx.services.characters?.clipInfo?.(a); }

  pass(car: Vehicle, hit: Impact | null) { if (!mayHarm()) return null; return this.once.pass(car, this.body.feet, hit, this.ctx.time); }

  start(car: Vehicle, knock: boolean, strength: number, yaw: number) { if (!harmAllowed()) return;
    const f = this.body.feet;
    let k = contact(car, f);
    const speed = Math.max(k.speed, strength * 0.8);
    const stumble = knock ? null : stumbleFor(this.ctx.physics, car, k, speed, f);
    if (stumble) { k = stumble.from; this.once.took(car, this.ctx.time); }
    else if (this.room(k) < Math.min(2, k.exit) && this.room(otherSide(k)) > this.room(k) + 1) k = otherSide(k);
    const hard = knock && forceOf(car, speed, k.edge) >= HARD_FROM && !!this.length(clipsFor('forward').hard);
    [this.dx, this.dz] = stumble ? [stumble.dx, stumble.dz] : pushOf(k, knock);
    const { way, off } = chooseWay(yaw, this.dx, this.dz), clips = clipsFor(way), plan = planFor(knock, speed, hard);
    let clip = hard ? clips.hard : knock ? clips.fall : clips.wobble, rise = hard ? clips.hardUp : clips.rise;
    if (!this.length(clip)) { clip = knock ? 'down' : 'hit'; rise = 'idle'; }
    const first = this.length(clip), time = Math.min(first?.duration ?? 0.6, hard ? 2 : 1.2), up = knock ? this.length(rise)?.duration ?? 0.8 : 0;
    const rises = knock ? time + plan.rest : time, ends = rises + up;
    this.yaw = yaw;
    squeezeOut(this.body, null);
    this.now = {
      car, way, knock, plan, dx: this.dx, dz: this.dz, ox: k.ox, oz: k.oz, push: speed, t: 0,
      rises, ends, free: knock ? rises + up * 0.7 : ends * 0.6, lands: knock ? first?.impact ?? 0.4 : -1,
      clip, rise, shown: null, from: yaw, turn: off * (knock ? 0.9 : 0.6),
      keep: 1, lastX: f.x, lastZ: f.z, lastV: 0, aside: 0, stumble,
    };
    if (!knock && speed < 3.5) {
      this.ctx.input.rumble(0.15, 100);
      this.ctx.services.audio?.play('impact_soft', { at: { x: f.x, y: f.y + 1, z: f.z }, volume: 0.5 });
    }
    this.body.vel.x = this.dx * plan.v0; this.body.vel.z = this.dz * plan.v0;
    stumble?.drive(this.body.vel, f, 0, 0, 1);
  }

  step(dt: number): boolean {
    const b = this.now;
    if (!b) return false;
    const { vel, feet } = this.body;
    if (b.lastV > 1) {
      const got = Math.hypot(feet.x - b.lastX, feet.z - b.lastZ) / dt / b.lastV;
      if (got < 0.5) b.keep = Math.max(0.25, b.keep - 4 * dt);
    }
    const before = b.t;
    b.t += dt;
    const input = this.ctx.input;
    const eager = b.t >= b.free && (input.axis('back', 'forward') !== 0 || input.axis('left', 'right') !== 0 || input.held('jump'));
    if (b.t >= b.ends || eager || (!b.knock && !this.body.grounded && b.t > 0.2)) {
      this.now = null;
      return false;
    }
    if (before < b.lands && b.t >= b.lands) {
      const surface = this.ctx.services.world?.surfaceAt(feet.x, feet.z, feet.y) || 'concrete';
      this.ctx.events.emit('player:land', { surface, speed: b.plan.hard ? 6 : Math.min(5.5, 3.2 + b.push * 0.15) });
      if (b.plan.hard) input.rumble(0.5, 180);
    }

    const hard = b.plan.hard, v = b.plan.v0 * (hard ? carryLeft(b.t) : slideLeft(b.t / b.plan.slide)) * b.keep;
    let vx = b.dx * v, vz = b.dz * v;
    if (b.stumble) { b.stumble.drive(vel, feet, b.t, dt, b.keep); vx = vel.x; vz = vel.z; }
    const k = contact(b.car, feet), room = k.exit + (hard ? 0.5 : b.knock ? 0.4 : 0.2);
    const closing = k.speed - (vx * k.ax + vz * k.az);
    const caught = room > 0 && k.ahead > -b.car.size.z - 1 && k.ahead < 0.6 + Math.max(0, closing) * 0.35 && (k.speed > 0.5 || k.ahead < 0.3);
    const want = caught && !b.stumble && b.t < (hard ? 1 : b.rises) ? Math.min(hard ? 5.5 : b.knock ? 4.2 : 3.6, 0.8 + room / Math.max(0.3, b.plan.slide - b.t)) : 0;
    b.aside += Math.max(-14 * dt, Math.min((hard ? 60 : 40) * dt, want - b.aside));
    if (b.aside > 0) {
      const has = vx * b.ox + vz * b.oz;
      if (has < b.aside) { vx += b.ox * (b.aside - has); vz += b.oz * (b.aside - has); }
      if (k.ahead < 0.5 && k.ahead > -1 && closing > 0 && b.t < (b.knock ? b.lands : b.plan.slide)) { const more = Math.min(closing * 0.6, hard ? 3.5 : 2); vx += k.ax * more; vz += k.az * more; }
    }
    vel.x = vx; vel.z = vz;
    squeezeOut(this.body, b.car);
    b.lastX = feet.x; b.lastZ = feet.z; b.lastV = Math.hypot(vx, vz);

    const span = Math.max(b.knock ? 0.55 : 0.4, (Math.abs(b.turn) * 1.5) / TURN), u = Math.min(1, b.t / span);
    this.yaw = wrapAngle(b.from + b.turn * u * u * (3 - 2 * u));
    return true;
  }

  show(): boolean {
    const b = this.now;
    if (!b) return false;
    const clip = b.knock && b.t >= b.rises ? b.rise : b.clip;
    if (clip === b.shown) return true;
    if (!b.shown) {
      this.c.oneShot?.(null);
      const f = this.body.feet;
      this.c.impact?.({ x: f.x - b.dx, y: f.y + 1, z: f.z - b.dz }, b.knock ? 0.3 : 0.25);
    }
    this.c.play(clip);
    b.shown = clip;
    return true;
  }
}
