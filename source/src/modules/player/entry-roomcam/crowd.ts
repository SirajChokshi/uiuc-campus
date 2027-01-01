import { damp } from '../camrig/math.ts';
import { apart, clamp, ramp, SHORT, wrap, type P3 } from './survey.ts';

export interface Other { readonly position: P3; readonly state: string; readonly closing?: boolean }
interface Mark { key: Other; x: number; y: number; z: number; w: number; hot: number; target: boolean; seen: number }

const NEAR = 5, FAR = 7;
const LINGER = 1.2;

export class Crowd {
  on = false;
  k = 0;
  private marks: Mark[] = [];
  private frame = 0;
  private linger = 0;

  reset() { this.marks.length = 0; this.on = false; this.k = this.linger = 0; }

  gather(me: P3, all: readonly Other[], target: Other | null, dt: number) {
    const id = ++this.frame;
    let n = 0;
    for (const h of all) {
      const p = h.position, x = p.x - me.x, y = p.y - me.y, z = p.z - me.z, d = Math.hypot(x, z);
      if (h.state === 'out' || d > FAR || Math.abs(y) > 2.5) continue;
      if (d < NEAR + 1) n++;
      let q = this.marks.find((o) => o.key === h);
      if (!q) this.marks.push((q = { key: h, x, y, z, w: this.k > 0.2 ? 0 : 1, hot: 0, target: false, seen: id }));
      const w = (1 - ramp(NEAR, FAR, d)) * (h.state === 'down' ? 0.4 : 1);
      const hot = h.state === 'windup' || h.state === 'strike' ? 1 : h.closing ? 0.7 : 0;
      q.x = x; q.y = y; q.z = z; q.seen = id; q.target = h === target;
      q.w += (w - q.w) * damp(4, dt);
      q.hot += (hot - q.hot) * damp(hot > q.hot ? 10 : 1, dt);
    }
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const q = this.marks[i];
      if (q.seen === id) continue;
      q.w -= q.w * damp(2.5, dt); q.hot = 0; q.target = false;
      if (q.w < 0.03) this.marks.splice(i, 1);
    }
    this.linger = n >= 2 ? LINGER : this.linger - dt;
    this.on = n >= 2 || (this.on && n >= 1 && this.linger > 0);
    this.k += ((this.on ? 1 : 0) - this.k) * damp(this.on ? 3 : 1.5, dt);
  }

  get count() { return this.marks.length; }
  private pair() { let n = 0; for (const q of this.marks) if (q.w > 0.5) n++; return n <= 2; }

  private care(q: Mark) { return q.w * (1 + 1.5 * q.hot + (q.target ? 1.2 : 0)); }

  between(lx: number, lz: number, t: number) {
    let sum = 0, mass = 1.5;
    for (const q of this.marks) {
      const a = wrap(Math.atan2(lx - q.x, lz - q.z) - t);
      if (Math.abs(a) > 1.6) continue;
      const c = this.care(q);
      sum += a * c; mass += c;
    }
    return sum / mass;
  }

  worth(t: number, len: number, half: number) {
    const L = Math.max(len, 0.5), lx = Math.sin(t) * L, lz = Math.cos(t) * L, fx = -Math.sin(t), fz = -Math.cos(t);
    const aim = t + clamp(this.between(lx, lz, t), -0.4, 0.4);
    let sc = 3 * Math.min(len, 3.4) + 5 * ramp(0.8, SHORT + 0.1, len);
    const share = 2.5 / Math.max(2.5, this.marks.length), two = this.pair() ? 1 : 0;
    for (const q of this.marks) {
      const c = this.care(q) * share, near = Math.hypot(q.x - lx, q.z - lz);
      const a = Math.abs(wrap(Math.atan2(lx - q.x, lz - q.z) - aim)) + Math.atan2(0.3, Math.max(near, 0.3));
      sc -= 6 * c * ramp(half * 0.75, half * 1.1, a);
      sc -= 6 * q.w * (1 - ramp(0.8, 1.9, near));
      const hid = 1 - ramp(0.15, 0.55, apart(lx, lz, q.x, q.z));
      sc -= (2.5 + q.hot) * c * hid;
      if (q.target) sc -= 4 * two * hid;
      sc -= 1.5 * c * ramp(0, 2.5, -(q.x * fx + q.z * fz));
    }
    return sc;
  }

  missing(t: number, len: number, half: number) {
    const L = Math.max(len, 0.5), lx = Math.sin(t) * L, lz = Math.cos(t) * L, aim = t + clamp(this.between(lx, lz, t), -0.4, 0.4);
    for (const q of this.marks) {
      if (q.w < 0.5) continue;
      const near = Math.hypot(q.x - lx, q.z - lz);
      if (near < 1) return true;
      if ((q.hot > 0.5 || q.target) && Math.abs(wrap(Math.atan2(lx - q.x, lz - q.z) - aim)) > half) return true;
      if (q.target && this.pair() && apart(lx, lz, q.x, q.z) < 0.3) return true;
    }
    return false;
  }

  nearest(lx: number, lz: number, fx: number, fz: number, most: number) {
    for (const q of this.marks) if (q.w > 0.5) { const f = (q.x - lx) * fx + (q.z - lz) * fz; if (f > 0.3) most = Math.min(most, f); }
    return most;
  }
}
