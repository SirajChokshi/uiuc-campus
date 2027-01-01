import type { Bounds, XZ } from '../../../core/data.ts';
import { bbox, dist, inRing, lerp, segX } from '../util.ts';
import { overlap } from './shape.ts';

const STUB = 0.1;

export class Paved {
  private list: { r: XZ[]; b: Bounds }[] = [];

  add(r: XZ[]) { this.list.push({ r, b: bbox(r) }); }

  clear(a: XZ, b: XZ, nx: number, nz: number, w: number): [number, number][] {
    const whole: [number, number][] = [[0, 1]];
    if (!this.list.length) return whole;
    const p: XZ = [a[0] + (nx * w) / 2, a[1] + (nz * w) / 2], q: XZ = [b[0] + (nx * w) / 2, b[1] + (nz * w) / 2], box = bbox([p, q]);
    const near = this.list.filter((o) => overlap(o.b, box));
    if (!near.length) return whole;
    const ts = [0, 1];
    for (const { r } of near) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const x = segX(p, q, r[j], r[i]);
      if (x) ts.push(x[0]);
    }
    ts.sort((u, v) => u - v);
    const out: [number, number][] = [];
    for (let i = 1; i < ts.length; i++) {
      const t0 = ts[i - 1], t1 = ts[i], m = (t0 + t1) / 2;
      if (t1 - t0 < 1e-9) continue;
      const x = lerp(p[0], q[0], m), z = lerp(p[1], q[1], m);
      if (near.some(({ r }) => inRing(r, x, z))) continue;
      const last = out[out.length - 1];
      if (last && t0 - last[1] < 1e-9) last[1] = t1; else out.push([t0, t1]);
    }
    if (out.length === 1 && out[0][0] === 0 && out[0][1] === 1) return whole;
    const len = dist(a, b);
    return out.filter(([t0, t1]) => (t1 - t0) * len >= STUB);
  }
}
