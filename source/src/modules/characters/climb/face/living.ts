
import type * as THREE from 'three/webgpu';

export const LIVING = 'living_face';

export function livingOf(m: THREE.Material | undefined | null): number {
  const v = m?.userData?.[LIVING];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(2, v) : 0;
}

const clamp = (x: number, a = 0, b = 1) => (x > a ? (x < b ? x : b) : a);
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

interface Q4 { x: number; y: number; z: number; w: number }

export class Life {
  smile = 0; frown = 0; surprise = 0; lids = 0; jaw = 0;
  holdY = 0; holdP = 0;
  private r: number;
  private t: number;
  private to = 0;
  private want = [0, 0, 0, 0, 0];
  private now = [0, 0, 0, 0, 0];
  private y0 = NaN; private p0 = 0;
  private k: number;

  constructor(seed: number, k: number) {
    this.r = 1 + (Math.floor(seed * 2147483646) % 2147483646);
    this.k = k;
    this.t = this.rand() * 10;
    this.pick();
    this.to = 0.4 + this.rand() * 0.8;
  }
  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }

  private pick() {
    const w = this.want, u = this.rand(), a = 0.6 + this.rand() * 0.4;
    w.fill(0);
    if (u < 0.3) { w[0] = 0.4 * a; }
    else if (u < 0.5) { w[1] = 0.3 * a; }
    else if (u < 0.7) { w[2] = 0.28 * a; }
    else if (u < 0.85) { w[4] = 0.08 * a; w[3] = 0.02; }
    else { w[0] = 0.18 * a; w[2] = 0.15 * a; }
    this.to = 0.9 + this.rand() * 1.4;
  }

  reset() { this.y0 = NaN; this.holdY = this.holdP = 0; }

  step(dt: number, calm: boolean, seen: boolean, head: Q4) {
    this.t += dt;
    if ((this.to -= dt) <= 0) this.pick();
    const e = 1 - Math.exp(-3.5 * dt), on = calm ? this.k : 0;
    for (let i = 0; i < 5; i++) {
      let g = this.want[i] * on;
      if (seen && i === 0) g = Math.max(g, 0.42 * on);
      if (seen && i === 2) g = Math.max(g, 0.18 * on);
      if (seen && i === 1) g = 0;
      this.now[i] += (g - this.now[i]) * e;
    }
    const breath = 0.5 + 0.5 * Math.sin(this.t * 1.6);
    this.smile = clamp(this.now[0] + on * 0.03 * Math.sin(this.t * 0.9));
    this.frown = clamp(this.now[1]);
    this.surprise = clamp(this.now[2] + on * 0.04 * breath);
    this.lids = clamp(this.now[3] + on * 0.01 * (0.5 + 0.5 * Math.sin(this.t * 0.7 + 1)));
    this.jaw = clamp(this.now[4] + on * 0.02 * breath);

    const { x, y, z, w } = head;
    const fx = -2 * (x * z + w * y), fy = -2 * (y * z - w * x), fz = -(1 - 2 * (x * x + y * y));
    const yaw = Math.atan2(-fx, -fz), pitch = Math.asin(clamp(fy, -1, 1));
    if (Number.isNaN(this.y0)) { this.y0 = yaw; this.p0 = pitch; }
    const back = 1 - Math.exp(-1.2 * dt);
    this.y0 = wrap(this.y0 + wrap(yaw - this.y0) * back);
    this.p0 += (pitch - this.p0) * back;
    this.holdY = clamp(wrap(this.y0 - yaw), -0.3, 0.3) * Math.min(1, this.k);
    this.holdP = clamp(this.p0 - pitch, -0.2, 0.2) * Math.min(1, this.k);
  }
}
