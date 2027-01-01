
import type { Drive, Vel } from '../feel/drive.ts';

const SPAN = 12;
const SHORT = 6, RECENT = 4;
const SAME = Math.cos(0.5);

interface Sum { x: number; z: number; net: number; path: number; share: number; lost: number }

export class Headway {
  private xs = new Float64Array(SPAN);
  private zs = new Float64Array(SPAN);
  private n = 0;
  private i = 0;
  private cx = 0; private cz = 0;
  private age = 0;
  private all: Sum = { x: 0, z: 0, net: 0, path: 0, share: 1, lost: 0 };
  private some: Sum = { x: 0, z: 0, net: 0, path: 0, share: 1, lost: 0 };
  held = false;
  private made = -1;

  reset() { this.n = this.i = this.age = 0; this.held = false; this.made = -1; }

  private sum(o: Sum, k: number, dt: number) {
    let x = 0, z = 0, path = 0;
    for (let j = 0; j < k; j++) {
      const at = (this.i - 1 - j + SPAN) % SPAN;
      x += this.xs[at]; z += this.zs[at]; path += Math.hypot(this.xs[at], this.zs[at]);
    }
    o.x = x; o.z = z; o.path = path; o.net = Math.hypot(x, z);
    o.share = path > 1e-6 ? o.net / path : 1; o.lost = (path - o.net) / (k * dt);
    return o;
  }

  moved(gait: Drive, v: Vel, mx: number, mz: number, dt: number, on: boolean) {
    this.made = -1;
    if (!on || gait.speed < 0.3 || gait.planting) { if (this.n) this.reset(); gait.moved(v, mx, mz, dt); return; }
    const ux = -Math.sin(gait.course), uz = -Math.cos(gait.course);
    if (this.n && ux * this.cx + uz * this.cz < SAME) this.reset();
    if (!this.n) { this.cx = ux; this.cz = uz; }
    this.xs[this.i] = mx; this.zs[this.i] = mz;
    this.i = (this.i + 1) % SPAN;
    if (this.n < SPAN) this.n++;

    if (!this.held) {
      if (this.n >= SHORT) { const s = this.sum(this.some, SHORT, dt); if (s.share < 0.6 && s.lost > 0.12) { this.held = true; this.age = SHORT; } }
    } else {
      const r = this.sum(this.some, RECENT, dt);
      if (r.path / (RECENT * dt) > 0.8 && r.share > 0.9 && r.x * ux + r.z * uz > -0.2 * r.path) { this.reset(); gait.moved(v, mx, mz, dt); return; }
      this.age = Math.min(SPAN, this.age + 1);
    }

    let fx = mx, fz = mz;
    if (this.held) {
      const k = this.age & ~1, s = this.sum(this.all, k, dt);
      if (s.share > 0.8 || s.lost < 0.05) this.held = false;
      else { fx = s.x / k; fz = s.z / k; this.made = s.net / k / dt; }
    }
    if (fx * ux + fz * uz < -0.25 * Math.hypot(fx, fz)) fx = fz = 0;
    gait.moved(v, fx, fz, dt);
  }

  speed(hs: number) {
    const s = this.made < 0 ? hs : this.made;
    this.made = -1;
    return s;
  }
}
