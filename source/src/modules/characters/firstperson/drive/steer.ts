
import { clamp, damp, lerp, ramp } from '../gait/kit.ts';

const TOP = 2.6, BACK = 3.4, ACC = 16, GAIN = 8;
const MOVE = 0.28, MOVE_PER = 0.14;
const SMALL = 0.08, GIVE = 0.1;
const SETTLE = 1.4, ASTRAY = 0.32;

const ease = (u: number) => { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };

export class Steering {
  angle = 0; rate = 0; goal = 0;
  h = [0.3, 0.3];
  lift = [0, 0];
  open = [0, 0];
  load = [0, 0];
  home = 0.3; lo = -0.15; hi = 1.05;
  bias = [0.04, -0.03];
  live = true;
  private t = [-1, -1];
  private len = [0.3, 0.3]; private from = [0, 0]; private to = [0, 0]; private high = [1, 1];
  private way = [0, 0]; private lift0 = [0, 0]; private open0 = [0, 0];
  private carry = 0;
  private calm = 0; private rest = 0; private last = 0; private idle = 2.5; private n = 0;
  private seenRate = 0; private dir = 0; private held = 0; private cut = false;

  fit(home: number, lo: number, hi: number) { this.home = home; this.lo = lo; this.hi = hi; }

  reset(angle = 0) {
    this.angle = this.goal = angle; this.rate = this.seenRate = this.calm = this.rest = this.dir = this.held = 0;
    this.idle = 2; this.cut = false;
    for (let s = 0; s < 2; s++) {
      this.h[s] = clamp(this.rest0(s) + clamp(s ? angle : -angle, -0.25, 0.25), this.lo, this.hi);
      this.t[s] = -1; this.lift[s] = this.open[s] = this.load[s] = 0;
    }
  }
  private rest0(s: number) { return this.home + this.bias[s]; }
  get moving() { return this.t[0] >= 0 ? 0 : this.t[1] >= 0 ? 1 : -1; }
  private wayOf(s: number, dir: number) { return s ? dir : -dir; }
  private room(s: number, way: number) { return way > 0 ? this.hi - this.h[s] : this.h[s] - this.lo; }
  private free(dir: number) {
    const m = this.moving;
    const r0 = this.room(0, -dir) + GIVE, r1 = this.room(1, dir) + GIVE;
    return Math.max(0, m === 0 ? r1 : m === 1 ? r0 : Math.min(r0, r1));
  }

  private go(s: number, to: number, len: number, high = 1, way = 0) {
    this.from[s] = this.h[s]; this.to[s] = clamp(to, this.lo, this.hi); this.t[s] = 0; this.len[s] = len; this.high[s] = high;
    this.last = s; this.way[s] = way; this.lift0[s] = this.lift[s]; this.open0[s] = this.open[s];
  }

  drive(goal: number, dt: number) {
    this.goal = goal;
    if (dt <= 0) return;
    const left = goal - this.angle, dir = Math.sign(left), far = Math.abs(left);
    this.decide(left, dt);
    const back = this.angle * dir < 0;
    const top = back ? lerp(TOP, BACK, ramp(0, 0.5, Math.abs(this.angle))) : TOP;
    let want = clamp(left * GAIN, -top, top);
    const stop = Math.sqrt(2 * ACC * 0.7 * far);
    want = clamp(want, -stop, stop);
    const m = this.moving;
    if (m >= 0 && this.way[m] === dir && dir) {
      const rem = Math.max(0.08, (1 - this.t[m]) * this.len[m]);
      const cap = Math.max(0.8, this.carry / rem);
      want = clamp(want, -cap, cap);
    }
    const acc = ACC * (back || want * this.rate < 0 || Math.abs(want) < Math.abs(this.rate) ? 1.6 : 1) * dt;
    this.rate += clamp(want - this.rate, -acc, acc);
    let d = this.rate * dt;
    if (far < 0.003 && Math.abs(this.rate) < 0.1) { d = left; this.rate = 0; }
    if (d) {
      const most = this.free(Math.sign(d));
      if (Math.abs(d) > most) { d = Math.sign(d) * most; this.rate = d / dt; }
    }
    if (m >= 0) this.carry -= d * this.way[m];
    this.angle += d;
    this.step(d, left - d, dt);
  }

  follow(turned: number, dt: number) {
    if (dt <= 0) return;
    const d = turned - this.angle;
    this.seenRate += (d / dt - this.seenRate) * damp(12, dt); this.rate = this.seenRate;
    const left = this.rate * 0.3;
    this.goal = turned + left;
    this.decide(left, dt);
    this.angle = turned;
    this.step(d, left, dt);
  }

  private step(d: number, left: number, dt: number) {
    const busy = Math.abs(this.rate) > 0.2 || Math.abs(left) > 0.05;
    this.calm = busy ? 0 : this.calm + dt;
    this.rest -= dt;
    for (let s = 0; s < 2; s++) {
      const x = s ? 1 : -1;
      if (this.t[s] < 0) {
        this.h[s] = clamp(this.h[s] + x * d, this.lo - GIVE, this.hi + GIVE);
        this.open[s] += (0 - this.open[s]) * damp(20, dt);
        this.lift[s] += (0 - this.lift[s]) * damp(20, dt);
        const work = clamp(Math.abs(this.rate) / 2, 0, 1) * (this.moving >= 0 ? 1 : 0.7);
        this.load[s] += (work - this.load[s]) * damp(10, dt);
        continue;
      }
      const k = (this.t[s] = Math.min(1, this.t[s] + dt / this.len[s]));
      this.h[s] = lerp(this.from[s], this.to[s], ease((k - 0.15) / 0.65));
      const fade = 1 - ramp(0, 0.6, k), hi = this.high[s];
      this.lift[s] = Math.max(ramp(0.05, 0.35, k) * (1 - ramp(0.6, 0.9, k)) * hi, this.lift0[s] * fade);
      this.open[s] = Math.max(ramp(0, 0.25, k) * (1 - ramp(0.7, 1, k)) * Math.min(1, 0.3 + hi), this.open0[s] * fade);
      this.load[s] += (0 - this.load[s]) * damp(14, dt);
      if (k >= 1) { this.t[s] = -1; this.lift[s] = this.open[s] = 0; this.rest = 0.05; this.cut = false; this.way[s] = 0; }
    }
  }

  private decide(left: number, dt: number) {
    const far = Math.abs(left), dir = far > SMALL ? Math.sign(left) : 0;
    if (dir !== this.dir) { this.dir = dir; this.held = 0; }
    if (far > 0.25) this.held += dt;
    const m = this.moving;
    if (m >= 0) {
      if (!this.cut && dir && dir !== this.way[m] && this.t[m] < 0.8 && (this.way[m] || far > 0.2)) {
        this.go(m, lerp(this.h[m], this.rest0(m), 0.5), 0.18, 0.01);
        this.cut = true;
      } else if (dir && dir === this.way[m] && this.t[m] < 0.55) {
        const w = this.wayOf(m, dir), want = this.landing(m, w, Math.max(0, far - Math.max(0, this.carry)));
        if ((want - this.to[m]) * w < 0) this.to[m] += (want - this.to[m]) * damp(18, dt);
      }
      return;
    }
    if (dir) {
      this.idle = Math.max(this.idle, 1.5);
      const r0 = this.room(0, -dir), r1 = this.room(1, dir), least = Math.min(r0, r1);

      const through = this.goal * dir > 0.25;
      const back = this.angle * dir < -0.1 && !through;
      const lead = (back ? -dir : dir) > 0 ? 1 : 0;
      let s = 1 - lead, theirs = s ? r0 : r1, mine = s ? r1 : r0;
      if (mine > theirs + 0.15 && theirs < far) { s = lead; const q = mine; mine = theirs; theirs = q; }
      const w = this.wayOf(s, dir);
      const home = back && Math.abs(this.goal) < 0.2;
      const astray = home && (this.h[s] + w * far - this.rest0(s)) * w > 0.3;
      if (least + 0.04 >= far && !astray) return;
      if (this.rest > 0 && least > 0.02) return;
      if (!back && this.held < 0.06 && least > 0.12) return;
      if (home && (this.h[s] - this.rest0(s)) * w < 0.08 && mine > 0.2) return;
      const len = MOVE + MOVE_PER * 0.5;
      const pace = (back ? BACK : TOP) * 0.65;
      theirs = Math.max(0, theirs);
      let carry = home ? Math.min(theirs, far * 0.9) : Math.min(theirs, far * 0.45, pace * len);
      carry = Math.min(theirs, Math.max(carry, far - (this.hi - this.lo) * 0.9));
      const to = this.landing(s, w, far - carry);
      this.carry = carry;
      this.go(s, to, MOVE + MOVE_PER * Math.abs(to - this.h[s]), 1, dir);
      return;
    }
    if (this.rest > 0) return;
    if (this.calm > SETTLE && Math.abs(this.angle) < 0.3) {
      const e0 = this.h[0] - this.rest0(0), e1 = this.h[1] - this.rest0(1);
      const s = Math.abs(e0) > Math.abs(e1) ? 0 : 1, e = s ? e1 : e0;
      if (Math.abs(e) > ASTRAY) {
        this.go(s, this.rest0(s) + e * 0.15, 0.4 + 0.2 * Math.abs(e), 0.7); this.calm = SETTLE * 0.6;
        return;
      }
    }
    if (this.live && this.calm > 0.4 && Math.abs(this.angle) < 0.3) {
      this.idle -= dt;
      if (this.idle <= 0) {
        this.n++;
        const s = this.n % 3 === 0 ? this.last : 1 - this.last, r = Math.sin(this.n * 12.9898) * 43758.5453, u = r - Math.floor(r);
        const off = this.h[s] - this.rest0(s), by = (off > 0.04 ? -1 : off < -0.04 ? 1 : u > 0.5 ? 1 : -1) * (0.07 + 0.06 * u);
        this.go(s, this.h[s] + by, 0.42, 0.3);
        this.idle = 2.5 + 3 * u;
      }
    }
  }

  private landing(s: number, w: number, after: number) {
    const stroke = Math.min(after, (this.hi - this.lo) * 0.95);
    const end = this.rest0(s) + w * (Math.abs(this.goal) < 0.2 ? -0.04 : Math.min(0.06, stroke * 0.15));
    return clamp(end - w * stroke, this.lo + 0.03, this.hi - 0.03);
  }
}
