import type { Animator } from '../motion.ts';
import { clamp, damp, ease, mix } from '../motionfx/pose.ts';
import type { Rig } from '../rig.ts';
import { Gate } from './gate.ts';
import { Inertia } from './inertia.ts';
import type { Intent } from './intent.ts';
import { Poise } from './poise.ts';
import { Stance } from './stance.ts';
import { Stroll } from './stroll.ts';

interface Moves { kind: string | null; ask(p: Poise): void; trust: number }

export class Carriage {
  lag = 0; turned = 0;
  heft = 1;
  most = Infinity; push = Infinity;
  hardAt = Infinity;
  early = 0;
  stride = 0.4; strideMost = 0.6;
  private spin = 0;
  readonly stance: Stance;
  readonly gate = new Gate();
  readonly poise = new Poise();
  private inertia = new Inertia();
  private stroll = new Stroll();
  on = false;
  private slow = 0; private ahead = 0; private pressed = 0; private warm = false;
  private left = 0;
  private calm = false;
  private trust = 1; private face = 0; private moves: Moves | null = null;

  constructor(r: Rig) { this.stance = new Stance(r); }

  reset() {
    this.lag = this.spin = this.turned = this.slow = this.ahead = this.pressed = this.left = 0; this.trust = 1;
    this.on = this.warm = this.calm = false; this.stance.reset(); this.gate.reset(); this.inertia.clear(); this.poise.reset(); this.stroll.reset();
  }
  get wearing() { return this.stroll.wearing; }
  set strollArms(k: number) { this.stroll.armsK = k; }
  set strollWear(k: number) { this.stroll.wearK = k; }

  follow(ctl: Intent, moves: Moves, facing: number, yaw: number, turned: number, dt: number, pace: number, on: boolean, calm = false) {
    this.on = on; this.calm = calm; this.moves = moves;
    if (!on) {
      this.spin = dt > 0 ? turned / dt : 0; this.lag = yaw; this.slow = 0; this.ahead = this.pressed = this.left = 0; this.turned = turned;
      this.stroll.reset(); this.face = facing + yaw;
      return;
    }
    if (dt <= 0) { this.turned = 0; this.lag = yaw; return; }
    const want = ctl.speed, meant = want > 0 ? ctl.turn : 0;
    this.gate.hear(want, facing + meant, dt);

    this.lag = clamp(yaw - turned, -2.6, 2.6);
    const rate = turned / dt;
    this.slow += (clamp(rate, -4, 4) - this.slow) * damp(12, dt);
    const run = ease(1.5, 4, Math.max(pace, want * 0.8));
    const top = mix(10, 10.8, run) * this.heft, acc = Math.min(220 * this.heft, this.push), gain = 26 * this.heft;
    const n = Math.ceil(dt / (1 / 120) - 1e-6), h = dt / n;
    let did = 0;
    for (let i = 0; i < n; i++) {
      const ahead2 = this.early > 0 && Math.abs(meant) < 3.4 ? clamp(meant, -this.early, this.early) : 0;
      const d = ahead2 - this.lag, far = Math.abs(d), cap = Math.min(this.most, top + (3 * ease(0.9, 1.8, far) + 5 * ease(1.8, 2.4, far)) * Math.max(this.heft, 0.85));
      const left2 = meant - ahead2;
      const rest = d * left2 > 0 && Math.abs(meant) < 3.4 ? Math.abs(left2) * ease(0.1, 0.5, Math.abs(left2)) : 0, whole = far + rest;
      const stop = Math.sign(d) * Math.min(whole * gain, Math.sqrt(2 * acc * 0.7 * whole));
      const goal = clamp(this.slow * (1 - ease(0, 0.6, rest)) + stop, -cap, cap);
      this.spin += clamp(goal - this.spin, -acc * h, acc * h);
      const m = this.spin * h;
      this.lag += m; did += m;
    }
    this.turned = did;
    this.face = facing + this.lag;
    this.left = clamp(meant - this.lag, -3.4, 3.4);
    this.ahead += (clamp(mix(-this.lag, this.left, clamp(this.early)) * this.stride, -this.strideMost, this.strideMost) - this.ahead) * damp(this.early > 0 ? 8 : 14, dt);
    const hard = Math.abs(this.spin) * (this.hardAt < Infinity ? 6 / this.hardAt : 1);
    this.pressed += (ease(2.5, 7, hard) - this.pressed) * damp(hard > 4 ? 30 : 6, dt);
  }
  get lead() { return this.on ? this.ahead : 0; }
  get hot() { return this.pressed; }

  heard(a: Animator, ctl: Intent, dt: number, pace: number) {
    if (!this.on || dt <= 0 || !this.moves) return;
    const M = this.moves, S = this.stance;
    const lead = S.at(0).z - S.at(1).z, foot = Math.abs(lead) > 0.2 ? (lead > 0 ? 0 : 1) : -1;
    this.stroll.hear(a, ctl, dt, this.turned, ctl.speed > 0 ? this.left : 0, pace, !M.kind && !this.calm && this.gate.chop < 0.3, foot);
  }

  over(a: Animator, R: Rig, spare: Rig, dt: number, arms: number) {
    const P = this.poise, t = Math.max(dt, 0);
    P.ask();
    if (this.on && this.moves) { this.moves.ask(P); this.trust += ((a.ctl?.target() ? 0 : this.moves.trust) - this.trust) * damp(10, t); }
    const worn = this.on && this.stroll.apply(R, spare, t, arms);
    this.stance.outward = P.outward;
    return this.poise.apply(R, t, this.face, this.on && !this.calm ? this.left : 0, this.trust, arms) || worn;
  }

  join(R: Rig, broke: boolean, span: number, dt: number) {
    if (!this.on) { this.warm = false; return; }
    if (broke && this.warm && dt > 0) this.inertia.join(R, span * mix(1, 1.4, this.gate.chop), dt);
    this.warm = true;
    this.inertia.apply(R, Math.max(dt, 0));
    R.fk();
  }
}
