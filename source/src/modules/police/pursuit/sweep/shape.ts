import { edgePoint } from '../../nav.ts';
import type { SearchZone } from '../api.ts';
import { isHide, type Patch, type Plan } from './plan.ts';
import { SWEEP } from './tune.ts';

const N = 40, TAU = Math.PI * 2, STEP = TAU / N;
const MOST = 4 * 400;

export class Shape {
  readonly zone: SearchZone;
  private r = new Float32Array(N);
  private want = new Float32Array(N);
  private P: Plan;
  private stock: number;
  private fresh = true;

  constructor(P: Plan, stock = P.radius) {
    this.P = P; this.stock = stock;
    this.zone = { at: [P.at[0], P.at[1]], radius: stock, outline: new Array(N * 2).fill(0), swept: [] };
    this.update(0);
  }

  update(dt: number) {
    const P = this.P, F = P.frontier, pad = P.driving ? 22 : 12, [dx, dz] = P.dir;
    for (let i = 0; i < N; i++) {
      const a = i * STEP, al = Math.cos(a) * dx + Math.sin(a) * dz;
      this.want[i] = F * (1 + (al > 0 ? SWEEP.ahead * al : SWEEP.behind * al)) * (P.driving ? 0.55 : 0.7);
    }
    for (const p of P.patches) {
      if (p.opens > F || p.off < 1) continue;
      const i = Math.round(((p.bearing + TAU) % TAU) / STEP) % N, v = p.off + pad;
      if (v > this.want[i]) this.want[i] = v;
    }
    const w = this.want, t = new Float32Array(N), fall = P.driving ? 0.86 : 0.9;
    for (let i = 0; i < N; i++) t[i] = Math.max(w[i], w[(i + 1) % N] * fall, w[(i + N - 1) % N] * fall, w[(i + 2) % N] * fall * fall, w[(i + N - 2) % N] * fall * fall);
    const k = this.fresh ? 1 : Math.min(1, dt * 1.5);
    this.fresh = false;
    let area = 0, sum = 0;
    for (let i = 0; i < N; i++) { w[i] = (t[(i + N - 1) % N] + 2 * t[i] + t[(i + 1) % N]) / 4; sum += w[i] * w[i]; }
    const raw = (this.stock * (F / P.radius)) / Math.sqrt(sum / N || 1), fit = P.driving ? Math.min(1.3, Math.max(0.9, raw)) : raw;
    for (let i = 0; i < N; i++) {
      const v = w[i] * fit;
      this.r[i] += (v - this.r[i]) * k;
      this.zone.outline[i * 2] = P.at[0] + Math.cos(i * STEP) * this.r[i];
      this.zone.outline[i * 2 + 1] = P.at[1] + Math.sin(i * STEP) * this.r[i];
    }
    for (let i = 0; i < N; i++) area += 0.5 * this.r[i] * this.r[(i + 1) % N] * Math.sin(STEP);
    this.zone.radius = Math.sqrt(area / Math.PI);
  }

  contains(x: number, z: number) {
    const ox = x - this.P.at[0], oz = z - this.P.at[1], a = ((Math.atan2(oz, ox) + TAU) % TAU) / STEP, i = Math.floor(a) % N, f = a - Math.floor(a);
    return Math.hypot(ox, oz) <= this.r[i] * (1 - f) + this.r[(i + 1) % N] * f;
  }

  swept(p: Patch, x: number, z: number) {
    const s = this.zone.swept;
    if (s.length >= MOST) s.splice(0, 40);
    if (p.e) { const a = edgePoint(p.e, p.s0), b = edgePoint(p.e, p.s1); s.push(a.x, a.z, b.x, b.z); return; }
    const d = Math.hypot(p.x - x, p.z - z);
    if (isHide(p.kind) && d > 2) { s.push(x, z, p.x, p.z); return; }
    const ux = d > 1 ? (p.x - x) / d : 1, uz = d > 1 ? (p.z - z) / d : 0;
    s.push(p.x - uz * 5, p.z + ux * 5, p.x + uz * 5, p.z - ux * 5);
  }
}
