

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const ease = (t: number) => { const k = clamp01(t); return k * k * (3 - 2 * k); };
export const ramp = (a: number, b: number, v: number) => ease((v - a) / (b - a));

export const FADE = 0.3;
export const HOLD = 0.25;
export const STEP = 1 / 20;
const FEW = 8;

export class Fade {
  held = 0; t = 0;
  on = false;
  private fresh = false;
  private before = 0;

  start(before = 0, quick = false) { this.held = this.t = 0; this.fresh = true; this.before = before; this.on = true; this.rate = quick ? 1.5 : 1; }
  private rate = 1;
  stop() { this.on = false; }

  step(dt: number, missing: number) {
    if (!this.on) return 0;
    if (this.fresh) { this.fresh = false; return 1; }
    const d = Math.min(Math.max(dt, 0), STEP);
    if (this.t === 0 && this.held < HOLD && missing - this.before > FEW) { this.held += Math.max(d, 1 / 120); return 1; }
    this.t += d * this.rate;
    if (this.t >= FADE) { this.on = false; return 0; }
    return 1 - ease(this.t / FADE);
  }
}

export const FROM = 3, AT = 0.4;
const IN = 3.5, OUT = 1.6, WAITING = 2.5;
const STAY = 0.1, LINGER = 1;

export interface Approach {
  left: number;
  side: number; half: number;
  speed: number; aim: number;
  waits?: boolean;
}

export function want(a: Approach) {
  const lane = 1 - ramp(a.half + 0.1, a.half + 0.8, Math.abs(a.side));
  const bound = ramp(0.3, 1.2, a.speed) * ramp(0.5, 0.8, a.aim);
  return lane * bound * ramp(FROM, AT, a.left);
}

export class Pull {
  k = 0;
  private stay = 0;
  private stood = 0;
  private after = false;

  approach(a: Approach, dt: number) {
    let goal = a.waits ? 1 : want(a);
    if (this.after) {
      if (a.left > 0.8 || (this.stay <= 0 && goal > 0.2)) this.after = false;
      else return this.release(dt);
    }
    const paused = Math.abs(a.speed) < 0.6 && Math.abs(a.side) < a.half + 0.5;
    this.stood = paused ? this.stood + dt : 0;
    if (paused && this.stood < LINGER) goal = Math.max(goal, Math.min(this.k, ramp(FROM, AT, a.left)));
    this.k = goal > this.k ? Math.min(goal, this.k + (a.waits ? WAITING : IN) * dt) : Math.max(goal, this.k - OUT * dt);
    return this.k;
  }

  crossed() { this.after = true; this.stay = STAY; this.stood = 0; }

  release(dt: number) {
    if (this.stay > 0) { this.stay -= dt; return this.k; }
    this.k = Math.max(0, this.k - OUT * dt);
    return this.k;
  }

  reset() { this.k = this.stay = this.stood = 0; this.after = false; }
}
