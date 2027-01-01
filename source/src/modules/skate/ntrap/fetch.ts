import type { Anim } from '../../characters/api.ts';
import type { DrivenBody } from '../../player/api.ts';
import { clamp, mix, smooth, wrap } from '../ride.ts';
import { actFor, type Act, type Fall, type Lot } from '../tumble.ts';

type P3 = { x: number; y: number; z: number };
const fx = (yaw: number) => -Math.sin(yaw), fz = (yaw: number) => -Math.cos(yaw);
const toward = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export const RISE = 1.6, LONGEST = 3.1;
const STRAY = 1.4;
const SHORT = 0.42;
const FLICK = 0.4, ONTO = 0.26;
const HURRY = 1.4;
const STEP = 0.2;

export const fetches = (f: Fall) => f.hard && f.reason !== 'water';

export function fallFor(f: Fall, length: (a: Anim) => number, sideways: boolean): Act {
  const act = actFor({ ...f, seconds: RISE }, length, sideways);
  if (act.clips.length > 1) {
    const [down, up] = act.clips, a = length(down.name), b = length(up.name), k = Math.min(1, RISE / (a + b));
    return { face: act.face, seconds: (a + b) * k, clips: [{ at: 0, name: down.name, seconds: a * k + 0.05 }, { at: a * k, name: up.name, seconds: b * k + 0.1 }] };
  }
  const c = act.clips[0], len = length(c.name) || 1, seconds = clamp(len * 1.15, 0.95, 1.3);
  return { face: act.face, seconds, clips: [{ at: 0, name: c.name, seconds: seconds + 0.05 }] };
}

export type Stage = 'down' | 'jog' | 'flick' | 'onto' | 'done';

export class Fetch {
  on = false;
  stage: Stage = 'down';
  x = 0; y = 0; z = 0; gy = 0; yaw = 0; roll = 0; lift = 0;
  struck = 0;
  face = 0;
  flick = 0; onto = 0;
  heading = 0;

  private vx = 0; private vy = 0; private vz = 0; private spin = 0; private sign = 1;
  private t = 0; private at = 0; private rise = 0; private pace = 0; private top = 3;
  private lot!: Lot;
  private from = { x: 0, z: 0, yaw: 0 };
  private to = { x: 0, z: 0 };
  private gait: Anim = 'idle';

  begin(at: P3, yaw: number, f: Fall, sign: number, act: Act, lot: Lot) {
    const a = f.back ? f.yaw + Math.PI - sign * 0.9 : f.yaw + sign * 0.4;
    const sp = f.back ? 3.2 : clamp(f.speed * 0.8, 3.4, 6);
    Object.assign(this, { on: true, stage: 'down', x: at.x, y: at.y, z: at.z, gy: at.y, yaw, roll: 0, lift: 0, struck: 0, face: act.face, flick: 0, onto: 0, heading: f.yaw,
      vx: fx(a) * sp, vz: fz(a) * sp, vy: 2.4, spin: sign * 5, sign, t: 0, at: 0, rise: act.seconds, pace: 0, lot, gait: 'idle' });
  }
  end() { this.on = false; }

  get up() { return this.on && this.stage !== 'down'; }
  get done() { return this.stage === 'done'; }

  private floor(x: number, z: number, near: number) { return this.lot.ground(x, near + 0.5, z, 1.2); }
  private lies(b: DrivenBody, x: number, z: number) {
    const g = this.floor(x, z, b.feet.y);
    return Math.abs(g - b.feet.y) <= STEP && b.free(x, g, z);
  }

  step(dt: number, b: DrivenBody, eager: boolean) {
    this.t += dt; this.at += eager && (this.stage === 'flick' || this.stage === 'onto') ? dt * HURRY : dt;
    const p = b.feet;
    switch (this.stage) {
      case 'down':
        this.skitter(dt, b);
        if (this.t >= this.rise * (eager ? 0.85 : 1) && b.grounded) this.setOff(b);
        return;
      case 'jog': {
        const dx = this.x - p.x, dz = this.z - p.z, d = Math.hypot(dx, dz), left = d - SHORT;
        this.face = toward(dx, dz);
        this.pace = Math.min(this.top * (eager ? 1.35 : 1), this.pace + (eager ? 30 : 18) * dt, 1.4 + left * (eager ? 10 : 7));
        const moved = this.move(b, dx / d, dz / d, Math.min(this.pace, Math.max(0, left) / dt), dt);
        if (left < 0.06 || this.at > 1 || (this.at > 0.15 && moved < this.pace * dt * 0.3)) this.arrive(b);
        return;
      }
      case 'flick': {
        b.vel.x = b.vel.z = 0; b.step(dt);
        this.flick = clamp(this.at / FLICK);
        const turn = smooth(0.3, 0.9, this.flick);
        this.x = mix(this.from.x, this.to.x, turn); this.z = mix(this.from.z, this.to.z, turn);
        this.yaw = wrap(this.from.yaw + wrap(this.heading - this.from.yaw) * turn);
        this.pose(turn, Math.sin(turn * Math.PI) * 0.16);
        if (this.flick >= 1) { this.struck = 1.5; this.from.x = p.x; this.from.z = p.z; this.go('onto'); }
        return;
      }
      case 'onto': {
        this.onto = clamp(this.at / ONTO);
        const u = smooth(0, 1, this.onto), x = mix(this.from.x, this.x, u), z = mix(this.from.z, this.z, u);
        b.vel.x = (x - p.x) / dt; b.vel.z = (z - p.z) / dt; b.step(dt);
        this.face = wrap(this.heading - Math.PI / 2);
        if (this.onto >= 1) { b.vel.x = b.vel.z = 0; this.go('done'); }
        return;
      }
      case 'done': b.vel.x = b.vel.z = 0; b.step(dt); return;
      default: { const never: never = this.stage; return never; }
    }
  }

  private go(s: Stage) { this.stage = s; this.at = 0; }
  private pose(righted: number, hop = 0) {
    const r = Math.PI * (smooth(0.02, 0.4, this.t) + righted);
    this.roll = this.sign * r;
    this.lift = 0.03 * Math.sin(r / 2) + 0.08 * Math.abs(Math.sin(r)) + hop;
  }
  private move(b: DrivenBody, dx: number, dz: number, v: number, dt: number) {
    const x0 = b.feet.x, z0 = b.feet.z;
    b.vel.x = dx * v; b.vel.z = dz * v; b.step(dt);
    const gait: Anim = this.top > 2.4 ? 'run' : 'walk';
    if (gait !== this.gait || Math.round(this.at * 60) % 6 === 0) { this.gait = gait; b.play(gait, Math.max(1.2, v)); }
    return Math.hypot(b.feet.x - x0, b.feet.z - z0);
  }

  private skitter(dt: number, b: DrivenBody) {
    const p = b.feet, sp = Math.hypot(this.vx, this.vz);
    if (sp > 0.08) {
      const dx = this.vx / sp, dz = this.vz / sp, d = sp * dt, nx = this.x + dx * d, nz = this.z + dz * d;
      const wall = this.lot.blocked(this.x, this.gy + 0.3, this.z, dx, dz, d + 0.5);
      const edge = !wall && b.grounded && this.t > 0.1 && !this.lies(b, nx + dx * 0.15, nz + dz * 0.15);
      if (wall || edge) { this.vx *= wall ? -0.3 : 0; this.vz *= wall ? -0.3 : 0; if (wall) this.struck = sp * 0.5; }
      else { this.x = nx; this.z = nz; }
      const far = Math.hypot(this.x - p.x, this.z - p.z);
      if (far > STRAY) { const k = Math.exp(-12 * dt); this.vx *= k; this.vz *= k; }
    } else this.vx = this.vz = 0;
    const g = this.lot.ground(this.x, Math.max(this.y, p.y) + 0.4, this.z, 8);
    this.gy = Number.isNaN(g) ? Math.min(this.gy, p.y) : g;
    this.vy -= 16 * dt; this.y += this.vy * dt;
    if (this.y <= this.gy) {
      if (this.vy < -1.5) this.struck = -this.vy;
      const k = Math.exp(-(this.t > 0.3 ? 5 : 2.6) * dt);
      this.y = this.gy; this.vy = this.vy < -2 ? -this.vy * 0.25 : 0; this.vx *= k; this.vz *= k; this.spin *= Math.exp(-6 * dt);
    }
    this.yaw = wrap(this.yaw + this.spin * dt);
    this.pose(0);
  }

  private setOff(b: DrivenBody) {
    const p = b.feet;
    this.vx = this.vz = this.vy = 0; this.y = this.gy; this.pose(0);
    const d = Math.hypot(this.x - p.x, this.z - p.z), left = d - SHORT;
    const room = clamp(LONGEST - this.t - FLICK - ONTO - 0.15, 0.3, 0.8);
    this.top = clamp(left / room + 1.2, 2, 4.5);
    if (left < 0.1) this.arrive(b); else this.go('jog');
  }

  private arrive(b: DrivenBody) {
    const p = b.feet, dx = this.x - p.x, dz = this.z - p.z, d = Math.hypot(dx, dz);
    b.vel.x = b.vel.z = 0;
    this.gait = 'idle'; b.play('idle');
    if (d > 0.15) this.face = toward(dx, dz);
    this.from.x = this.x; this.from.z = this.z;
    if (Math.abs(wrap(this.yaw - this.heading)) > Math.PI / 2) this.from.yaw = this.yaw = wrap(this.yaw + Math.PI);
    else this.from.yaw = this.yaw;
    this.heading = wrap(this.heading + clamp(wrap(this.yaw - this.heading), -0.6, 0.6));
    const reach = this.lies(b, this.x, this.z) ? 0.6 : 0.1, k = d > reach ? reach / d : 1;
    this.to.x = p.x + dx * k; this.to.z = p.z + dz * k;
    if (k < 1) this.y = this.gy = p.y;
    this.go('flick');
  }
}
