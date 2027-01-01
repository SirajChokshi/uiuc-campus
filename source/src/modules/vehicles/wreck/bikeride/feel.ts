import type { RideChassis } from '../../twowheel/chassis.ts';
import { approach, clamp, driveAccel, smooth } from '../../twowheel/model.ts';
import type { Crooked } from './hook.ts';
import type { Harm } from './rules.ts';

const PULL = 0.42;
const WOBBLE = 0.16, WANDER = 0.1;
const TAIL = 0.065;
export const LEAST_TOP = 0.74, LEAST_POWER = 0.62;
const TAU = Math.PI * 2, WRAP = TAU * 100;

const ease = (x: number, to: number, rate: number, dt: number) => x + (to - x) * (1 - Math.exp(-rate * dt));
const felt = (x: number) => (x > 0.02 ? Math.pow(x, 0.75) : 0);

export class Feel implements Crooked {
  top = 1; power = 1; grip = 1; brakes = 1;
  rock = 0; nod = 0; bars = 0;

  private pull = 0; private wobble = 0; private shimmy = 0; private wander = 0; private tailMax = 0; private roll = 0; private thump = 0;
  private on = 0; private live = 0; private beat = 0; private drift: number; private pedal = 0;
  private tail = 0; private rate = 0; private steer = 0;
  private c!: RideChassis;
  private dt = 0; private v = 0; private drive = 0; private brake = 0; private health = 1; private going = 0;

  constructor(id: number) { this.drift = (Math.abs(id) * 2.399) % TAU; }

  set(h: Harm, k = 1) {
    const f = felt(h.front) * k, r = felt(h.rear) * k, tf = felt(h.flatF) * k, tr = felt(h.flatR) * k, fr = h.frame * k;
    const bent = Math.min(1.3, f + 0.7 * r), flat = Math.min(1.5, tf + tr);
    this.pull = h.side * PULL * Math.min(1.2, f + 0.5 * r + 0.25 * fr);
    this.wobble = WOBBLE * Math.min(1.2, f + 0.6 * r);
    this.shimmy = Math.min(1.2, f + 0.5 * r + 0.6 * tf);
    this.wander = WANDER * Math.min(1.3, tf + 0.8 * tr);
    this.tailMax = TAIL * Math.min(1.2, tr + 0.35 * tf);
    this.roll = 0.75 * flat + 0.15 * bent + 0.2 * fr;
    this.thump = Math.min(1.2, bent + 0.6 * flat);
    this.top = Math.max(LEAST_TOP, 1 - 0.18 * fr - 0.09 * flat - 0.04 * bent);
    this.power = Math.max(LEAST_POWER, 1 - 0.28 * fr - 0.14 * flat - 0.06 * bent);
    this.grip = 1 - Math.min(0.14, 0.08 * f + 0.04 * r + 0.07 * flat);
    this.brakes = 1 - Math.min(0.15, 0.07 * f + 0.08 * tf + 0.04 * tr);
    return f + r + tf + tr + fr > 0.01;
  }

  rest() { this.on = this.live = this.tail = this.rate = this.rock = this.nod = this.bars = this.pedal = 0; }

  step(c: RideChassis, dt: number, v: number, drive: number, brake: number, rolling: boolean, health: number) {
    this.c = c; this.dt = dt; this.v = v; this.drive = drive; this.brake = brake; this.health = health;
    this.on = approach(this.on, 1, dt * 1.5);
    this.live = approach(this.live, rolling ? 1 : 0, dt * (rolling ? 3 : 8));
    this.going = this.on * this.live * smooth(1.5, 5, v);
    this.pedal = ease(this.pedal, brake, 8, dt);
    const sp = clamp(v, 0, 16);
    this.beat = (this.beat + dt * TAU * (1.5 + 0.07 * sp)) % WRAP;
    this.drift = (this.drift + dt * TAU * (0.45 + 0.02 * sp)) % WRAP;

    const g = this.going, wave = this.wave(), sway = this.sway();
    const corner = clamp(this.steer, -1, 1);
    const goal = this.tailMax * g * (0.6 * sway + 0.7 * corner + 0.4 * this.pedal * sway);
    const was = this.tail;
    this.tail = ease(was, goal, 7, dt);
    this.rate = clamp((this.tail - was) / dt, -0.25, 0.25);

    this.rock = g * clamp(0.05 * this.wobble / WOBBLE * wave + 0.015 * this.wander / WANDER * sway, -0.07, 0.07);
    this.nod = g * 0.008 * this.thump * Math.sin(this.beat * 2);
    this.bars = g * 0.13 * this.shimmy * wave - 1.6 * this.tail;
    return this;
  }

  private wave() { return Math.sin(this.beat) * (0.75 + 0.25 * Math.sin(this.beat * 0.23)); }
  private sway() { return 0.65 * Math.sin(this.drift) + 0.35 * Math.sin(this.drift * 1.43 + 1); }

  turn(want: number, s: number, most: number) {
    this.steer = s;
    const g = this.going;
    if (g <= 0) return want;
    const guide = Math.abs(this.c.ask.guide);
    const free = (1 - 0.6 * smooth(0.3, 0.9, Math.abs(s))) * (1 - smooth(0.35, 0.8, guide));
    const sp = Math.max(this.v, 5);
    const pull = (this.pull * (1 + 0.5 * this.pedal)) / sp;
    const shake = (this.wobble * this.wave() + this.wander * this.sway()) * (1 - 0.4 * smooth(9, 17, this.v));
    const held = want * (1 - (1 - this.grip) * g);
    const cap = Math.min(0.3 * most, 0.24);
    return held + clamp((pull + shake) * free, -cap, cap) * g + this.rate;
  }

  push(a: number, v: number) {
    if (this.drive <= 0 || this.on <= 0) return a;
    const c = this.c, A = c.ask, P = c.profile!, h = this.health;
    if (A.slow > 0 && v > 3.2) return a;
    const kt = 1 + (Math.min(1, this.top / (0.8 + 0.2 * h)) - 1) * this.on, kp = 1 + (Math.min(1, this.power / (0.6 + 0.4 * h)) - 1) * this.on;
    if (kt > 0.999 && kp > 0.999) return a;
    const plain = driveAccel(P, v, A.effort, this.drive, c.rough, h, A.draft);
    let mine = driveAccel(P, v / kt, A.effort, this.drive, c.rough, h, A.draft);
    if (mine > 0) mine *= kp * (1 + 0.12 * Math.min(1, this.thump) * Math.sin(this.beat));
    return a + mine - plain;
  }

  slow(decel: number, v: number) {
    if (v <= 0 || this.drive < 0 || this.c.skid > 0 || this.c.ask.skid) return decel;
    if (this.brake > 0) return decel * (1 - (1 - this.brakes) * this.on);
    if (this.drive > 0) return decel;
    return decel + this.roll * this.on * (0.6 + 0.05 * Math.min(v, 16));
  }

  lay(rel: number, hold: number) {
    if (this.tail === 0) return rel;
    const k = Math.min(1, this.dt * 14);
    return rel - this.tail * (k + 2 * this.dt * (1 - k)) * hold;
  }
}
