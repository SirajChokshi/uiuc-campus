import { clamp, damp, ease, lerp, ramp, Spring, Track, wander } from '../camrig/math.ts';

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const soft = (v: number, knee: number, most: number) => {
  const a = Math.abs(v) - knee, r = most - knee;
  return a <= 0 ? v : Math.sign(v) * (knee + r * Math.tanh(a / r));
};

export interface Ride {
  yaw: number; pitch: number; roll: number;
  leanPitch: number; leanRoll: number; heave: number;
  y: number;
  speed: number;
  accel: number; lateral: number;
  steer: number;
  slip: number;
  air: boolean;
  length: number;
}

export class Steady {
  pitch = 0; roll = 0;
  lift = 0;
  private grade = new Track(); private bank = new Track();
  private nod = new Spring(); private sway = new Spring(); private bob = new Spring();
  private level = new Track();
  private held = 0;

  update(r: Ride, dt: number, cut: boolean) {
    const wild = ramp(0.45, 0.9, Math.max(Math.abs(r.pitch), Math.abs(r.roll)));
    if (cut) { this.grade.set(r.pitch); this.bank.set(r.roll); this.nod.set(r.leanPitch); this.sway.set(r.leanRoll); this.bob.set(r.heave); this.level.set(r.y); this.held = r.pitch; }
    if (!r.air) this.held = r.pitch;
    const grade = this.grade.to(r.air ? lerp(this.held, r.pitch, 0.4) : r.pitch, 0.22, dt, 0.6, 6, 1.5);
    const bank = this.bank.to(r.roll, 0.35, dt, 0.4, 5, 1.5);
    const nod = this.nod.to(r.leanPitch, 0.18, dt), sway = this.sway.to(r.leanRoll, 0.25, dt);
    const drawnP = r.pitch + r.leanPitch, drawnR = r.roll + r.leanRoll;
    this.pitch = lerp(drawnP + soft(grade + nod * 0.5 - drawnP, 0.04, 0.09), drawnP, wild);
    this.roll = lerp(drawnR + soft(bank * 0.6 + sway * 0.3 - drawnR, 0.05, 0.12), drawnR, wild);
    const y = this.level.to(r.y, 0.12, dt, 0.85, 10, 20), h = this.bob.to(r.heave, 0.15, dt);
    if (Math.abs(y - r.y) > 0.5) this.level.set(r.y);
    this.lift = soft((this.level.x - r.y) * 0.6 + (h - r.heave) * 0.6, 0.02, 0.05) * (1 - wild);
  }
}

export class Give {
  x = 0; y = 0; z = 0; turn = 0;
  phase = 0; amount = 0;
  private fore = new Spring(); private side = new Spring(); private look = new Spring(); private jolt = new Spring();
  private t = 0; private was = 0; private rate = 0; private heave = 0;

  update(r: Ride, dt: number, cut: boolean, calm = 1) {
    if (cut) { for (const s of [this.fore, this.side, this.look, this.jolt]) s.set(0); this.was = r.yaw; this.rate = 0; this.heave = r.heave; }
    const k = lerp(1, 0.7, ramp(5.5, 11, r.length)) * calm, sp = Math.abs(r.speed), on = r.air ? 0 : 1;
    if (dt > 0) {
      this.rate += (clamp(wrap(r.yaw - this.was) / dt, -2.5, 2.5) - this.rate) * damp(8, dt);
      const kick = clamp((r.heave - this.heave) / dt, -1, 1);
      this.jolt.to(clamp(-kick * 0.04, -0.012, 0.012), 0.12, dt);
    }
    this.was = r.yaw; this.heave = r.heave;
    const go = ramp(0.3, 3, sp);
    this.z = this.fore.to(-0.035 * Math.tanh(r.accel / 7) * go * on, 0.3, dt) * k;
    this.x = this.side.to(0.03 * Math.tanh(r.lateral / 8) * go * on, 0.35, dt) * k;
    this.t += dt * lerp(0.6, 2.2, ramp(0, 30, sp));
    const hum = ramp(2, 30, sp) * on;
    this.y = (this.jolt.x + wander(this.t * 3, 1.3) * 0.003 * hum) * k;
    this.phase = (this.t * 0.5) % 1;
    const into = 0.1 * Math.tanh((this.rate * 0.18 + r.steer * 0.12) / 0.1) * ramp(3, 9, r.speed);
    const along = -0.2 * Math.tanh(r.slip * 3) * ramp(6, 12, r.speed);
    this.turn = this.look.to(lerp(into, along, ramp(0.1, 0.3, Math.abs(r.slip))), 0.4, dt, 0.5) * k;
    this.amount = clamp(Math.max(hum * 0.5, Math.hypot(this.x, this.z) / 0.04, Math.abs(this.y) / 0.015), 0, 1);
  }
}

export const TURN = 2.3, UP = -0.5, DOWN = 0.75;

export class Gaze {
  yaw = 0; pitch = 0;
  private idle = 0;
  private home = -1; private fromYaw = 0; private fromPitch = 0; private span = 0.6;

  reset() { this.yaw = this.pitch = this.idle = 0; this.home = -1; }

  update(lookX: number, lookY: number, speed: number, pad: boolean, dt: number) {
    const sp = Math.abs(speed);
    if (Math.abs(lookX) + Math.abs(lookY) > 1e-5) {
      this.idle = 0; this.home = -1;
      this.yaw = clamp(this.yaw - lookX, -TURN, TURN);
      this.pitch = clamp(this.pitch + lookY, UP, DOWN);
      return;
    }
    this.idle += dt;
    if (this.home < 0) {
      if (!this.yaw && !this.pitch) return;
      const wait = pad ? lerp(0.8, 0.25, ramp(2, 15, sp)) : sp < 1.5 ? Infinity : lerp(1.8, 0.9, ramp(3, 25, sp));
      if (this.idle < wait) return;
      this.home = 0; this.fromYaw = this.yaw; this.fromPitch = this.pitch;
      this.span = 0.45 + Math.max(Math.abs(this.yaw), Math.abs(this.pitch)) * 0.3;
    }
    this.home = Math.min(1, this.home + dt / this.span);
    const k = 1 - ease(this.home);
    this.yaw = this.fromYaw * k; this.pitch = this.fromPitch * k;
    if (this.home >= 1) { this.yaw = this.pitch = 0; this.home = -1; }
  }
}

export class Backing {
  on = 0; turn = 0;
  private held = 0; private live = false;
  private w = new Spring(); private side = new Spring();

  update(speed: number, asked: boolean, steer: number, inward: number, dt: number, cut: boolean) {
    if (cut) { this.held = 0; this.live = false; this.w.set(0); this.side.set(0); }
    if (asked && speed < -0.6) this.held += dt; else if (!this.live) this.held = 0;
    if (this.held > 0.35) this.live = true;
    if (this.live && (speed > 0.3 || (!asked && speed > -0.4))) { this.live = false; this.held = 0; }
    this.on = this.w.to(this.live ? 1 : 0, this.live ? 0.5 : 0.35, dt);
    const s = this.side.to(clamp(steer / 0.35, -1, 1), 0.5, dt);
    this.turn = (s * 0.45 - inward * 0.12 * (1 - Math.abs(s))) * this.on;
  }
}
