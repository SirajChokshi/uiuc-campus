import type { XZ } from '../../../../core/data.ts';
import { clamp } from '../../nav.ts';
import { ODDS } from './tuning.ts';

export const turnOf = (ax: number, az: number, bx: number, bz: number) => Math.atan2(az * bx - ax * bz, ax * bx + az * bz);
export const veer = (x: number, z: number, a: number): XZ => { const c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, z * c - x * s]; };

export interface Seen { t: number; x: number; z: number; vx: number; vz: number; steer: number; brake: boolean; signal: number; nose?: XZ }

export interface Sighting {
  at: XZ;
  vel: XZ;
  from: XZ;
  lean: number;
  slowing: number;
  cruise: number;
  car: boolean;
  steady: number;
  chaser: XZ | null;
}

export type Choice = 'straight' | 'left' | 'right' | 'back';
const CHOICES: Choice[] = ['straight', 'left', 'right', 'back'];
const USUAL: Record<Choice, number> = { straight: 0.68, left: 0.15, right: 0.15, back: 0.02 };

export const choiceOf = (a: number): Choice => (Math.abs(a) < 0.6 ? 'straight' : Math.abs(a) > 2.3 ? 'back' : a > 0 ? 'left' : 'right');

export class Habits {
  n: Record<Choice, number> = { straight: 0, left: 0, right: 0, back: 0 };
  sly: Record<Choice, number> = { straight: 0, left: 0, right: 0, back: 0 };
  minor = 0;
  total = 0;
  pace = 0;

  reset() { for (const c of CHOICES) this.n[c] = this.sly[c] = 0; this.minor = this.total = this.pace = 0; }

  note(c: Choice, sly = false) {
    const m = sly ? this.sly : this.n;
    for (const k of CHOICES) m[k] *= 0.9;
    m[c] += 1;
  }

  moved(speed: number, minor: boolean, dt: number) {
    this.total += dt; if (minor) this.minor += dt;
    if (speed > 1.5) this.pace = this.pace ? this.pace + (speed - this.pace) * Math.min(1, dt / 6) : speed;
  }

  odds(c: Choice) {
    let seen = 0, hid = 0;
    for (const k of CHOICES) { seen += this.n[k]; hid += this.sly[k]; }
    const u = USUAL[c];
    const a = (this.n[c] + 3 * u) / (seen + 3) / u, b = (this.sly[c] + 1.5 * u) / (hid + 1.5) / u;
    return clamp(a * b, 1 / ODDS.habit, ODDS.habit);
  }

  get shortcut() { return clamp(1 + 4 * (this.minor / (this.total + 10) - 0.1), 0.8, ODDS.habit); }
}

export class Watch {
  list: Seen[] = [];
  readonly habits = new Habits();
  private ref: XZ | null = null;
  private run = 0;
  private last: Choice | null = null;

  reset() { this.list.length = 0; this.habits.reset(); this.ref = null; this.run = 0; this.last = null; }
  cut() { this.list.length = 0; this.ref = null; this.run = 0; this.last = null; }

  get latest(): Seen | undefined { return this.list[this.list.length - 1]; }

  add(s: Seen, car: boolean, minor = false) {
    const p = this.latest;
    if (p && (s.t - p.t > 1.5 || Math.hypot(s.x - p.x, s.z - p.z) > 40)) this.cut();
    const q = this.latest;
    this.list.push(s);
    while (this.list.length > 2 && s.t - this.list[0].t > 6) this.list.shift();
    if (!q) return;
    const dt = s.t - q.t, sp = Math.hypot(s.vx, s.vz);
    if (dt <= 0) return;
    this.habits.moved(sp, minor, dt);
    if (sp < (car ? 4 : 2.5)) return;
    const hx = s.vx / sp, hz = s.vz / sp;
    if (!this.ref) { this.ref = [hx, hz]; return; }
    const d = sp * dt, a = turnOf(this.ref[0], this.ref[1], hx, hz);
    this.run += d;
    if (Math.abs(a) > 1) {
      const c = choiceOf(a);
      if (this.last === c && this.run < (car ? 160 : 25)) this.habits.note('back');
      else if (this.run > (car ? 25 : 6)) this.habits.note(c);
      this.last = c; this.ref = [hx, hz]; this.run = 0;
    } else {
      this.ref = veer(this.ref[0], this.ref[1], a * Math.min(1, d / (car ? 60 : 20)));
      if (this.run > (car ? 220 : 45)) { this.habits.note('straight'); this.run = 0; this.last = null; }
    }
  }

  private before(ago: number) {
    const L = this.list, end = L[L.length - 1];
    for (let i = L.length - 1; i >= 0; i--) if (end.t - L[i].t >= ago) return L[i];
    return L[0];
  }

  read(car: boolean, chaser: XZ | null): Sighting | null {
    const s = this.latest;
    if (!s) return null;
    const sp = Math.hypot(s.vx, s.vz);
    const out: Sighting = { at: [s.x, s.z], vel: [s.vx, s.vz], from: [0, 0], lean: 0, slowing: 0, cruise: sp, car, steady: 1, chaser };
    if (sp < 0.5) return out;
    const hx = s.vx / sp, hz = s.vz / sp;
    let ax = 0, az = 0, n = 0, top = sp, steer = 0, k = 0, brakes = 0;
    const [lo, hi] = car ? [0.9, 2.2] : [0.5, 1.4];
    for (const o of this.list) {
      const ago = s.t - o.t, v = Math.hypot(o.vx, o.vz);
      if (ago < 5) top = Math.max(top, v);
      if (ago >= lo && ago <= hi && v > 1) { ax += o.vx / v; az += o.vz / v; n++; }
      if (ago <= 0.5) { steer += o.steer; k++; if (o.brake) brakes++; }
    }
    const al = Math.hypot(ax, az);
    out.from = n && al > n * 0.5 ? [ax / al, az / al] : [hx, hz];
    const m = this.before(car ? 0.5 : 0.4), mv = Math.hypot(m.vx, m.vz), span = s.t - m.t;
    const rate = span > 0.15 && mv > 1 ? turnOf(m.vx / mv, m.vz / mv, hx, hz) / span : 0;
    const swung = turnOf(out.from[0], out.from[1], hx, hz);
    const nose = s.nose && s.nose[0] * hx + s.nose[1] * hz > 0 ? turnOf(hx, hz, s.nose[0], s.nose[1]) : 0;
    const dead = (v: number, d: number) => Math.sign(v) * Math.max(0, Math.abs(v) - d);
    let lean = car
      ? dead(rate, 0.25) * 1.1 + dead(swung, 0.2) * 1.2 + dead(steer / (k || 1), 0.3) * 0.8 + dead(nose, 0.15) * 1.5
      : Math.abs(swung) < 1.2 ? dead(swung, 0.5) * 0.5 : 0;
    if (s.signal) lean += s.signal * 0.8;
    if (Math.abs(swung) > 0.9 && Math.abs(rate) < (car ? 0.6 : 1.5)) { out.from = [hx, hz]; lean = s.signal * 0.8; }
    else if (car && Math.abs(rate) < 0.2) lean = s.signal * 0.8 + lean * 0.3;
    out.lean = clamp(lean, -1, 1);
    const o = this.before(1), ov = Math.hypot(o.vx, o.vz), drop = s.t - o.t > 0.4 ? (ov - sp) / (s.t - o.t) : 0;
    out.slowing = car ? clamp((drop - 2) / 6 + (brakes / (k || 1)) * 0.3, 0, 1) : 0;
    out.cruise = top;
    const b = this.before(car ? 4 : 2);
    let ran = 0, sum = 0, cnt = 0;
    for (let i = this.list.indexOf(b) + 1; i < this.list.length; i++) {
      const u = this.list[i - 1], w = this.list[i];
      ran += Math.hypot(w.x - u.x, w.z - u.z); sum += Math.hypot(w.vx, w.vz); cnt++;
    }
    if (ran > 4) out.steady = clamp(Math.hypot(s.x - b.x, s.z - b.z) / ran, 0, 1);
    if (!car && cnt) {
      out.cruise = Math.max(sp * 0.8, sum / cnt);
      const r = this.before(0.4), rx = s.x - r.x, rz = s.z - r.z, rl = Math.hypot(rx, rz);
      if (rl > 1 && (rx * hx + rz * hz) / rl > 0.6) {
        const mx = (rx / rl) * 0.3 + hx * 0.7, mz = (rz / rl) * 0.3 + hz * 0.7, ml = Math.hypot(mx, mz) || 1;
        out.vel = [(mx / ml) * sp, (mz / ml) * sp];
      }
    }
    return out;
  }
}
