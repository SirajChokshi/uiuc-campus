
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

export const STEP_AT = 0.78, MOST = 1.5;
const SECONDS = 0.5;

export class Turning {
  body = 0;
  feet = new Float64Array(2);
  lift = new Float64Array(2);
  twist = 0;
  private from = 0; private by = 0; private t = -1; private lead = 0;
  private live = false; private last = 0; private settle = 0;

  reset() { this.live = false; this.t = -1; this.twist = 0; this.lift.fill(0); }
  get gather() { return this.t < 0 ? 0 : Math.sin(Math.PI * this.t); }

  update(gaze: number, free: number, dt: number) {
    if (this.live && Math.abs(wrap(gaze - this.last)) > 1.2) this.live = false;
    this.last = gaze;
    if (!this.live) { this.live = true; this.body = gaze; this.feet.fill(gaze); this.t = -1; this.twist = 0; this.lift.fill(0); return; }
    let gap = wrap(gaze - this.body);
    if (free > 0.01) {
      this.settle = 0.6;
      this.t = -1; this.lift.fill(0);
      this.body = wrap(this.body + gap * (1 - Math.exp(-dt * 16 * free)));
      gap = wrap(gaze - this.body);
      const most = MOST + (0.5 - MOST) * free;
      if (Math.abs(gap) > most) this.body = wrap(gaze - Math.sign(gap) * most);
      for (let s = 0; s < 2; s++) this.feet[s] = wrap(this.feet[s] + wrap(this.body - this.feet[s]) * Math.min(1, dt * 20 * free + (free > 0.9 ? 1 : 0)));
    } else {
      if (this.settle > 0) { this.settle -= dt; this.body = wrap(this.body + gap * (1 - Math.exp(-dt * 8))); this.feet.fill(this.body); gap = wrap(gaze - this.body); }
      if (this.t < 0 && Math.abs(gap) > STEP_AT) {
        this.from = this.body; this.by = clamp(gap, -1.2, 1.2); this.t = 0;
        this.lead = gap > 0 ? 0 : 1;
      }
      if (this.t >= 0) {
        this.by = clamp(this.by + wrap(gaze - (this.from + this.by)) * (1 - this.t), -1.3, 1.3);
        this.t = Math.min(1, this.t + dt / SECONDS);
        const a = clamp(this.t / 0.7, 0, 1), b = clamp((this.t - 0.3) / 0.7, 0, 1), L = this.lead, O = 1 - L;
        this.feet[L] = wrap(this.from + this.by * ease(a)); this.feet[O] = wrap(this.from + this.by * ease(b));
        this.lift[L] = Math.sin(Math.PI * a) * 0.06; this.lift[O] = Math.sin(Math.PI * b) * 0.06;
        this.body = wrap(this.from + this.by * ease(this.t));
        if (this.t >= 1) { this.t = -1; this.lift.fill(0); this.feet.fill(this.body); }
      }
      gap = wrap(gaze - this.body);
      if (Math.abs(gap) > MOST) {
        const push = gap - Math.sign(gap) * MOST;
        this.body = wrap(this.body + push); this.from += push;
        for (let s = 0; s < 2; s++) this.feet[s] = wrap(this.feet[s] + push);
      }
    }
    const want = clamp(wrap(gaze - this.body) * 0.4, -0.2, 0.2) * (1 - free);
    this.twist += (want - this.twist) * (1 - Math.exp(-dt * 8));
  }
}
