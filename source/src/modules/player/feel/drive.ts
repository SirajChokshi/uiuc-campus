import { wrapAngle, yawFromDir } from '../../../core/geo.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const WALK = 1.65, JOG = 4.3, SPRINT = 7.5, INDOOR_JOG = 3.1, INDOOR_SPRINT = 5;
export const RUN_FROM = 2.4;
const SHARP = 2.05;

export function stickPace(tilt: number, jog: number) {
  if (tilt < 0.5) return 0.9 + (WALK - 0.9) * ease(0, 0.45, tilt);
  return WALK + (jog - WALK) * ease(0.5, 0.88, tilt);
}

export const slopePace = (grade: number) => 1 - (grade > 0 ? clamp((grade - 0.25) * 0.3, 0, 0.12) : clamp((-grade - 0.45) * 0.2, 0, 0.06));

export interface Vel { x: number; z: number }

export function toward(v: Vel, tx: number, tz: number, rate: number) {
  const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz);
  if (d <= rate) { v.x = tx; v.z = tz; } else { v.x += (dx / d) * rate; v.z += (dz / d) * rate; }
}

function gain(sp: number, want: number, tight: boolean) {
  const boost = tight ? 1.15 : 1;
  if (sp >= JOG && want > JOG) return (8 + (want - sp) * 3.5) * boost;
  return (12 + (want - sp) * 6.5) * boost;
}
const braking = (sp: number, tight: boolean) => (18 + sp * 4) * (tight ? 1.25 : 1);

export class Drive {
  readonly heft = { brake: 1, plant: 1, carve: 1, cut: 1, ease: 1 };
  protected launch(sp: number, _goal: number) { return sp; }
  protected gather(a: number, _dt: number) { return a; }
  course = 0;
  speed = 0;
  aim: number | null = null;
  style: 'run' | 'whip' | 'air' | 'settle' = 'run';
  afloat = false;
  squared = false;
  planting = false;
  get quick() { return this.since < 0.3; }
  private since = 1;
  rate = 0;
  entry = 0;
  private ox = 0;
  private oz = 0;
  private wrote = false;
  private settle: number | null = null;
  private slide = 0;
  private sliding = 0;
  private side = 1;
  private free = 1;

  reset() { this.since = 1; this.rate = 0; this.wrote = this.planting = false; this.aim = this.settle = null; this.sliding = 0; this.free = 1; this.style = 'run'; }

  private adopt(v: Vel, yaw: number) {
    if (this.wrote && Math.abs(v.x - this.ox) + Math.abs(v.z - this.oz) < 1e-6) return;
    this.speed = Math.hypot(v.x, v.z);
    this.course = this.speed > 0.2 ? yawFromDir(v.x, v.z) : yaw;
  }
  private write(v: Vel) {
    this.ox = v.x = -Math.sin(this.course) * this.speed;
    this.oz = v.z = -Math.cos(this.course) * this.speed;
    this.wrote = true;
  }
  moved(v: Vel, mx: number, mz: number, dt: number) {
    if (!this.wrote) return;
    const got = Math.hypot(mx, mz) / dt;
    let on = 0;
    const share = this.speed > 0.3 ? Math.min(1, got / this.speed) : 1;
    this.free += (share - this.free) * (1 - Math.exp(-(share < this.free ? 15 : 30) * dt));
    if (this.speed > 0.5 && got > 0.6) {
      const real = yawFromDir(mx, mz), off = Math.abs(wrapAngle(real - this.course));
      on = ease(0.15, 0.5, off);
      if (on > 0) this.slide = this.sliding < 0.05 ? real : wrapAngle(this.slide + wrapAngle(real - this.slide) * (1 - Math.exp(-18 * dt)));
    }
    this.sliding += (on - this.sliding) * (1 - Math.exp(-(on > this.sliding ? 14 : 8) * dt));
    if (Math.abs(v.x - this.ox) + Math.abs(v.z - this.oz) > 1e-6) { this.ox = v.x; this.oz = v.z; }
  }

  rest(yaw: number) { this.settle = this.course = yaw; }

  bend(from: number, to: number) {
    let d = wrapAngle(to - from);
    if (Math.abs(d) > 2.7 && Math.sign(d) !== this.side) d += this.side * Math.PI * 2;
    else if (Math.abs(d) > 0.05) this.side = Math.sign(d);
    return d;
  }

  ahead(yaw: number, wx: number, wz: number) {
    if (this.squared) return 0;
    const wish = yawFromDir(wx, wz), diff = wrapAngle(wish - this.course), d = wrapAngle(wish - yaw);
    const side = !this.planting && this.leaving(diff) > 1.2 && Math.abs(diff) > SHARP ? (diff >= 0 ? 1 : -1) : this.side;
    return Math.abs(d) > 2.7 && Math.sign(d) !== side ? d + side * Math.PI * 2 : d;
  }

  private leaving(diff: number) {
    const sp = this.speed;
    return this.free < 0.8 && Math.abs(diff) > 0.5 ? Math.max(sp * this.free, Math.min(sp, 0.5)) : sp;
  }

  step(v: Vel, wx: number, wz: number, want: number, yaw: number, tight: boolean, dt: number) {
    this.adopt(v, yaw);
    let sp = this.speed, planted = false;
    this.rate = 0;
    this.since += dt;
    if (this.style === 'whip') this.since = 0;
    if (this.afloat) { this.swim(v, sp, wx, wz, want, yaw, dt); return false; }

    if (want <= 0) {
      this.planting = false;
      sp = Math.max(0, sp - braking(sp, tight) * this.heft.brake * dt);
      this.style = sp > 1 ? 'run' : 'settle';
      if (this.settle !== null && Math.abs(wrapAngle(this.settle - yaw)) < 0.02) this.settle = null;
      this.aim = this.settle === null ? null : this.faced(this.settle);
      this.speed = sp; this.write(v);
      return false;
    }

    const wish = yawFromDir(wx, wz);
    const diff = wrapAngle(wish - this.course);
    if (this.free < 0.8 && Math.abs(diff) > 0.5) { sp = this.leaving(diff); this.free = 1; }
    this.settle = wish;
    if (!this.planting && sp > 1.2 && Math.abs(diff) > SHARP) {
      this.planting = true; this.entry = sp; planted = sp > 5;
      this.side = diff >= 0 ? 1 : -1;
    }
    if (this.planting) {
      if (Math.abs(diff) < 1.6) this.planting = false;
      else {
        sp = Math.max(0, sp - (55 + this.entry * 6) * this.heft.plant * dt);
        if (sp > 0.4) {
          this.aim = sp > Math.max(2.4, this.entry * 0.5) ? this.course : wish; this.style = 'whip';
          this.speed = sp; this.write(v);
          return planted;
        }
        this.planting = false;
        sp = Math.min(sp, 0.4); this.course = wish;
      }
    }

    const off = Math.abs(wrapAngle(wish - yaw));
    if (sp < 0.9) this.course = wish;
    else {
      const max = (tight ? 22 : 20 - Math.min(sp, 8)) * this.heft.carve * dt;
      const m = clamp(diff * (1 - Math.exp(-22 * this.heft.carve * dt)), -max, max);
      this.course = wrapAngle(this.course + m);
      this.rate = m / dt;
    }
    const left = Math.abs(wrapAngle(wish - this.course));

    const behind = ease(1.1, 2.3, off);
    const goal = Math.min(want * (1 - 0.2 * this.heft.cut * ease(0.5, 1.6, left)), SPRINT - (SPRINT - 1.5) * behind);
    if (sp < goal) {
      if (sp < 0.3) sp = Math.min(goal, this.launch(Math.min(0.8, goal * 0.4), goal));
      sp = Math.min(goal, sp + this.gather(gain(sp, goal, tight), dt) * dt);
    } else sp = Math.max(goal, sp - (behind > 0 ? 50 : left > 0.4 ? 20 : 16 * this.heft.ease) * dt);

    this.aim = this.faced(sp > 1.5 && off < 1.2 ? this.course : wish);
    this.style = off > 1.2 ? 'whip' : 'run';
    this.speed = sp; this.write(v);
    return planted;
  }

  private swim(v: Vel, sp: number, wx: number, wz: number, want: number, yaw: number, dt: number) {
    this.planting = false; this.settle = null; this.style = 'air';
    if (want > 0) {
      const wish = this.aim = yawFromDir(wx, wz), diff = wrapAngle(wish - this.course);
      want *= 1 - 0.8 * ease(0.6, 2, Math.abs(wrapAngle(wish - yaw)));
      if (Math.abs(diff) < 1.6 || sp < 0.6) {
        this.course = sp < 0.6 ? wish : wrapAngle(this.course + clamp(diff, -4 * dt, 4 * dt));
        sp = want > sp ? Math.min(want, sp + 3 * dt) : Math.max(want, sp - 5 * dt);
      } else sp = Math.max(0, sp - 6 * dt);
    } else { this.aim = null; sp = Math.max(0, sp - 2.5 * dt); }
    this.speed = sp; this.write(v);
  }

  private faced(a: number) { return this.sliding < 0.02 ? a : wrapAngle(a + wrapAngle(this.slide - a) * Math.min(1, this.sliding * 1.2)); }

  fly(v: Vel, wx: number, wz: number, want: number, dt: number) {
    this.wrote = this.planting = false; this.sliding = this.rate = 0; this.free = 1;
    const sp = Math.hypot(v.x, v.z);
    this.style = 'air';
    if (want <= 0) {
      toward(v, 0, 0, 2.5 * dt);
      if (this.aim !== null && sp > 1.5) this.aim = yawFromDir(v.x, v.z); else this.aim = this.settle = null;
      return;
    }
    const wish = yawFromDir(wx, wz);
    this.aim = this.settle = wish;
    const diff = sp > 1 ? wrapAngle(wish - yawFromDir(v.x, v.z)) : 0;
    if (sp > 1.5 && Math.abs(diff) < 1.9) {
      const a = yawFromDir(v.x, v.z) + clamp(diff, -3.8 * dt, 3.8 * dt);
      const next = sp < want ? Math.min(want, sp + 10 * dt) : Math.max(want, sp - 6 * dt);
      v.x = -Math.sin(a) * next; v.z = -Math.cos(a) * next;
    } else toward(v, wx * want, wz * want, 13 * dt);
  }
}

export class Facing {
  vel = 0;

  step(yaw: number, d: number, style: Drive['style'] , sp: number, dt: number, carry = 0) {
    let rate: number, max: number, acc: number;
    switch (style) {
      case 'whip': rate = 22; max = 16.5; acc = 240; break;
      case 'run': rate = 20; max = 20 - Math.min(sp, 8) * 0.5; acc = 300; break;
      case 'air': rate = 10; max = 9; acc = 120; break;
      case 'settle': rate = 14; max = 12; acc = 240; break;
      default: { const never: never = style; return never; }
    }

    if (style === 'run' && Math.abs(carry) > 0.5) {
      this.vel += clamp(clamp(carry + d * rate, -max, max) - this.vel, -acc * dt, acc * dt);
      return wrapAngle(yaw + this.vel * dt);
    }
    const target = Math.sign(d) * Math.min(max, Math.abs(d) * rate, Math.sqrt(2 * acc * 0.8 * Math.abs(d)) + 0.5);
    this.vel += clamp(target - this.vel, -acc * dt, acc * dt);
    let m = this.vel * dt;
    if (Math.sign(m) === Math.sign(d) && Math.abs(m) > Math.abs(d)) { m = d; this.vel = m / dt; }
    return wrapAngle(yaw + m);
  }
}

export class Stick {
  x = 0;
  y = 0;
  tilt = 0;
  private peak = 0;
  private collapsing = 0;

  reset() { this.peak = this.collapsing = this.tilt = this.x = this.y = 0; }

  read(x: number, y: number, dt: number) {
    const t = Math.min(1, Math.hypot(x, y));
    if (t <= 0) { this.reset(); return; }
    const falling = t < this.peak - 0.25 && t < 0.6 && t < this.tilt + 0.02;
    if (falling && this.collapsing < 0.1) {
      this.collapsing += dt;
      if (t < 0.2) { this.tilt = 0; return; }
      return;
    }
    if (!falling) this.collapsing = 0;
    else this.peak = t;
    this.peak = Math.max(t, this.peak - dt * 4);
    this.x = x; this.y = y; this.tilt = t;
  }
}
