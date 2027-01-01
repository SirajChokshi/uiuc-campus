import type { XZ } from '../../../core/data.ts';
import type { CameraPose } from '../../player/api.ts';
import { dist } from '../nav.ts';
import { ahead, type Ground, type V3 } from './ground.ts';

export interface View {
  at: V3;
  yaw: number;
  range: number;
  high: number;
  mid: number;
}

const FOV = 50;
const LOW = 0.24;
const TURNS = [0, Math.PI, 0.45, -0.45, Math.PI - 0.45, Math.PI + 0.45, 0.9, -0.9, Math.PI - 0.9, Math.PI + 0.9, 1.57, -1.57];

export class Framing {
  readonly pose: CameraPose = { from: { x: 0, y: 0, z: 0 }, at: { x: 0, y: 0, z: 0 }, fov: FOV };
  private c: V3;
  private yaw: number;
  private range: number;
  private v: View;
  private drift: number;
  private t = 0;
  private constructor(v: View, yaw: number, range: number, drift: number) {
    this.v = v; this.yaw = yaw; this.range = range; this.drift = drift; this.c = { ...v.at };
    this.place();
  }

  static find(g: Ground, v: View, eye: V3, others: readonly XZ[] = [], oneSided = false): Framing | null {
    const { x, y, z } = v.at, look = { x, y: y + v.mid, z };
    let best: [number, number] | null = null, top = -Infinity;
    for (const k of [1, 0.75, 0.6]) {
      for (const t of TURNS) {
        if (oneSided && Math.abs(t) > 1.3) continue;
        const yaw = v.yaw + t, r = v.range * k, [fx, fz] = ahead(x, z, yaw, r);
        if (!g.sees(look, { x: fx, y: y + v.high, z: fz })) continue;
        let score = -Math.min(Math.abs(t), oneSided ? 9 : Math.abs(Math.PI - Math.abs(t)) + 0.15) * 3 - dist(fx, fz, eye.x, eye.z) * 0.12;
        for (const [ox, oz] of others) {
          const u = ((ox - x) * (fx - x) + (oz - z) * (fz - z)) / (r * r);
          if (u > 0.15 && u < 1.3 && dist(ox, oz, x + (fx - x) * u, z + (fz - z) * u) < 0.8) score -= 4;
        }
        if (score > top) { top = score; best = [yaw, r]; }
      }
      if (best) break;
    }
    if (!best) return null;
    const [yaw, r] = best;
    const open = (d: number) => { const [fx, fz] = ahead(x, z, yaw + d, r); return g.sees(look, { x: fx, y: y + v.high, z: fz }); };
    return new Framing(v, yaw, r, open(0.3) ? 0.3 : open(-0.3) ? -0.3 : 0);
  }

  get bearing() { return this.yaw; }

  update(dt: number, to?: V3) {
    this.t += dt;
    if (to) {
      const k = 1 - Math.exp(-5 * dt);
      this.c.x += (to.x - this.c.x) * k; this.c.z += (to.z - this.c.z) * k;
    }
    this.place();
  }

  private place() {
    const u = Math.min(1, this.t / 7), e = u * (2 - u), r = this.range * (1 - 0.08 * e), { c, v, pose } = this;
    const [fx, fz] = ahead(c.x, c.z, this.yaw + this.drift * e, r);
    pose.from.x = fx; pose.from.y = c.y + v.high; pose.from.z = fz;
    pose.at.x = c.x; pose.at.y = c.y + v.mid + LOW * r * Math.tan((FOV * Math.PI) / 360); pose.at.z = c.z;
  }
}
