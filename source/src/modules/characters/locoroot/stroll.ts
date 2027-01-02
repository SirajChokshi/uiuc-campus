import type { Animator } from '../motion.ts';
import { clamp, damp } from '../motionfx/pose.ts';
import type { Intent } from './intent.ts';
import { around, flipUpper, sample, wear } from './take.ts';
import { HEAD, NECK, type Rig } from '../rig.ts';
import { Library, type Choice } from './library.ts';
import { untwist } from './poise.ts';

interface Worn { c: Choice | null; u: number; k: number; most: number; total: number; done: number; t: number; on: boolean }
const blank = (): Worn => ({ c: null, u: 0, k: 0, most: 0, total: 0, done: 0, t: 0, on: false });

export class Stroll {
  private now = blank(); private was = blank();
  private held = 0; private idle = 9; private since = 9; private prior = 0; private left = 0; private starts = 0;

  armsK = 0.8;
  wearK = 1;

  reset() { this.now = blank(); this.was = blank(); this.held = this.prior = this.left = this.starts = 0; this.idle = this.since = 9; }
  get wearing() { return this.now.c && this.now.k > 0.2 ? this.now.c.take.clip.clip.name : null; }

  private wear(c: Choice | null, total: number, most: number) {
    if (!c) return;
    const old = this.now;
    this.now = this.was; this.was = old; old.on = false;
    Object.assign(this.now, { c, total, most, k: 0, done: 0, t: 0, on: true, u: total ? around(c.take, 0.06) : c.kind === 'stop' ? c.take.on * 0.5 : 0.04 });
    this.since = 0;
  }

  hear(a: Animator, ctl: Intent, dt: number, turned: number, turn: number, speed: number, ok: boolean, foot: number) {
    const want = ctl.speed, pressed = want >= 0.7, before = this.prior >= 0.7, W = this.now, wide = Math.abs(turn);
    this.since += dt; W.done += turned;
    if (!ok) W.on = false;
    else {
      const lib = Library.now, slow = pressed && want < 2.4;
      if (slow && !before && speed < 0.8 && this.idle > 0.25) {
        if (wide > 1) this.wear(lib.pick({ kind: 'start', pace: 'walk', turn, foot }), turn, 0.75);
        else this.wear(lib.pick({ kind: 'start', pace: 'walk', foot: foot >= 0 ? foot : this.starts++ % 2 }), 0, 0.6);
      } else if (slow && before && speed > 0.7 && wide > 1.15 && (Math.abs(this.left) <= 1.15 || this.since > 0.6) && this.since > 0.45) {
        this.wear(lib.pick({ kind: wide > 2.1 ? 'pivot' : 'cut', pace: 'walk', turn, phase: a.phase }, true), turn, 0.7);
      } else if (!pressed && before && this.prior < 2.4 && this.held > 0.5 && speed > 0.7 && speed < 2.6) {
        this.wear(lib.pick({ kind: 'stop', pace: 'walk', phase: a.phase }), 0, 0.6);
      } else if (W.on && W.c && (want >= 2.8 || (W.c.kind === 'stop') === pressed)) W.on = false;
    }
    if (pressed) { this.held += dt; this.idle = 0; } else { this.held = 0; this.idle += dt; }
    this.prior = want; this.left = turn;
  }

  apply(R: Rig, spare: Rig, dt: number, arms: number) {
    const W = this.now;
    if (W.on && W.c) {
      const T = W.c.take, rate = dt / T.clip.clip.dur;
      W.t += dt;
      if (W.total) {
        const goal = around(T, 0.06 + 0.86 * clamp(W.done / W.total));
        W.u = clamp(W.u + clamp(goal - W.u, rate * 0.9, rate * 2.6));
      } else W.u = clamp(W.u + rate * 1.15);
      if (W.u > (W.total ? 0.88 : 0.8) || W.t > 0.9) W.on = false;
    }
    let any = false;
    for (const L of [this.was, W]) {
      if (!L.c) continue;
      L.k += ((L.on ? L.most : 0) - L.k) * damp(L.on ? 12 : 9, dt);
      if (L.k < 0.01) { if (!L.on) L.c = null; continue; }
      sample(spare, L.c.take, L.u);
      const O = L.c.flip ? flipUpper(spare) : spare;
      untwist(O, L.c.take);
      if (L.total) { O.local[NECK].slerp(R.local[NECK], 0.5); O.local[HEAD].slerp(R.local[HEAD], 0.6); }
      const k = L.k * arms * this.wearK;
      wear(R, O, k, k * this.armsK);
      any = true;
    }
    if (any) R.fk();
    return any;
  }
}
