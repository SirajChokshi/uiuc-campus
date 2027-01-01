import type { V3 } from '../../../core/physics.ts';
import type { Ped } from '../../pedestrians/api.ts';

const MEET = 0.62;
const LANE = 0.5;
const LOOK = 1.3;
const PATIENCE = 0.9;
const CHECK = 0.5;
const AGAIN = 1.5;
const PASS = new Set(['npc', 'sit', 'down']);

type Vel = { x: number; z: number };
type Crowd = { near(x: number, z: number, r: number): Ped[] };
type Figure = { impact?(from: V3, strength?: number): void };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Shoulder {
  private now = 0;
  private check = 0;
  private met = new Map<Ped, number>();
  private worn = 0;
  private px = 0;
  private pz = 0;
  private loss = 0;
  private sx = 0;
  private sz = 0;
  private push = 0;
  private side = 1;
  private who: Ped | null = null;
  struck: Ped | null = null;
  force = 0;

  pass(f: V3, v: Vel, crowd: Crowd | undefined, body: Figure, dt: number) {
    if (!crowd) return;
    this.step(f, v, crowd.near(f.x, f.z, LOOK), dt);
    if (this.struck) body.impact?.(this.struck.position, 0.4 + 0.5 * this.force);
  }

  step(f: V3, v: Vel, people: readonly Ped[], dt: number) {
    this.struck = null; this.force = 0;
    this.now += dt;
    if (Math.hypot(f.x - this.px, f.z - this.pz) > 2) { this.met.clear(); this.check = this.push = this.worn = 0; this.who = null; }
    this.px = f.x; this.pz = f.z;
    this.worn = Math.max(0, this.worn - dt / 2);
    for (const [p, t] of this.met) if (this.now - t > AGAIN) this.met.delete(p);
    const sp0 = Math.hypot(v.x, v.z);
    if (sp0 < 0.2) { this.push = 0; this.check = 0; this.who = null; return; }
    const ux = v.x / sp0, uz = v.z / sp0;

    if (sp0 > 2.2) for (const p of people) {
      if (PASS.has(p.state) || this.met.has(p) || Math.abs(p.position.y - f.y) > 1.2) continue;
      const dx = p.position.x - f.x, dz = p.position.z - f.z, d = Math.hypot(dx, dz);
      const ahead = dx * ux + dz * uz, off = dz * ux - dx * uz;
      if (d < 1e-3 || ahead <= 0 || Math.abs(off) > LANE || d > 0.8 + Math.min(sp0, 8) * 0.03 - sp0 * dt) continue;
      const closing = sp0 - ((p.velocity?.x ?? 0) * ux + (p.velocity?.z ?? 0) * uz);
      if (closing < 2 && p.reaction !== 'bump' && p.state !== 'hit') continue;
      if (!this.who) this.choose(p, off);
      const on = ahead / d;
      this.met.set(p, this.now);
      this.force = clamp((sp0 * (0.45 + 0.55 * on) - 2) / 5, 0.15, 1);
      this.struck = p;
      this.loss = 0.3 + 0.2 * this.force; this.check = CHECK;
      const k = Math.min(sp0 * 0.4, 2.2) * this.side * (1 - this.worn);
      this.worn = Math.min(1, this.worn + 0.8);
      this.sx = -uz * k; this.sz = ux * k;
      break;
    }

    if (this.check > 0) {
      const w = Math.min(1, this.check / (CHECK * 0.6)), k = 1 - this.loss * w;
      v.x = v.x * k + this.sx * w; v.z = v.z * k + this.sz * w;
      this.check = Math.max(0, this.check - dt);
    }

    let pressed = false;
    for (const p of people) {
      if (PASS.has(p.state) || Math.abs(p.position.y - f.y) > 1.2) continue;
      const sp = Math.hypot(v.x, v.z);
      if (sp < 0.2) break;
      const dx = p.position.x - f.x, dz = p.position.z - f.z, d = Math.hypot(dx, dz);
      if (d < 1e-3) continue;
      const nx = dx / d, nz = dz / d, into = v.x * nx + v.z * nz;
      if (into <= 0 || d - into * dt > MEET) continue;
      pressed = true;
      if (this.push > PATIENCE) continue;
      if (!this.who) this.choose(p, dz * ux - dx * uz);
      const give = p.state === 'hit' ? 0.3 : 0;
      const room = Math.max(0, (d - MEET) / dt), cut = Math.max(0, into - room) * (1 - give);
      const tx = -nz * this.side, tz = nx * this.side;
      const along = v.x * tx + v.z * tz;
      const round = Math.max(0, Math.min(sp * 0.85, along + cut) - along);
      v.x += tx * round - nx * cut; v.z += tz * round - nz * cut;
    }
    const now = Math.hypot(v.x, v.z);
    if (now > sp0) { v.x *= sp0 / now; v.z *= sp0 / now; }
    this.push = pressed ? this.push + dt : Math.max(0, this.push - dt * 2);
    if (!pressed && this.push === 0 && this.check === 0) this.who = null;
  }

  private choose(p: Ped, off: number) {
    this.who = p;
    this.side = Math.abs(off) < 0.03 ? -this.side : off > 0 ? -1 : 1;
  }
}

const shoulders = new WeakMap<V3, Shoulder>();

export function shoulderPast(f: V3, v: Vel, crowd: Crowd | undefined, body: Figure, dt: number) {
  let s = shoulders.get(f);
  if (!s) shoulders.set(f, s = new Shoulder());
  s.pass(f, v, crowd, body, dt);
}
