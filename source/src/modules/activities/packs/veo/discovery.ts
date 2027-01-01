import type { Building, Polygon, XZ } from '../../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';

export const NEARBY = 100;
const EVERY = 0.3;
const SLACK = 1.2;

const OPEN = /^(canopy|skybridge|roof|underground)$/;
type Footprint = Pick<Building, 'kind' | 'polygon' | 'height'>;
export interface Lots { buildingsNear(x: number, z: number, r: number): readonly Footprint[] }

const boxes = new WeakMap<Polygon, ReturnType<typeof boundsOf>>();

export function inside(poly: Polygon, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], cuts: number[] = [];
  for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [px, pz] = r[j], ex = r[i][0] - px, ez = r[i][1] - pz, den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const qx = px - a[0], qz = pz - a[1], u = (qx * dz - qz * dx) / den;
    if (u < 0 || u >= 1) continue;
    const t = (qx * ez - qz * ex) / den;
    if (t > 0 && t < 1) cuts.push(t);
  }
  const len = Math.hypot(dx, dz);
  if (!cuts.length) return inPolygon(poly, a[0], a[1]) ? len : 0;
  cuts.sort((m, n) => m - n);
  cuts.push(1);
  let sum = 0, from = 0;
  for (const t of cuts) {
    const mid = (from + t) / 2;
    if (t > from && inPolygon(poly, a[0] + dx * mid, a[1] + dz * mid)) sum += t - from;
    from = t;
  }
  return sum * len;
}

export function hidden(lots: Lots, a: XZ, b: XZ) {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
  let through = 0;
  for (const q of lots.buildingsNear((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2)) {
    const poly = q.polygon;
    if (!poly?.[0] || poly[0].length < 3 || OPEN.test(q.kind) || (q as { underground?: unknown }).underground || q.height < 2) continue;
    let box = boxes.get(poly);
    if (!box) boxes.set(poly, (box = boundsOf(poly[0])));
    if (box.minX > x1 || box.maxX < x0 || box.minZ > z1 || box.maxZ < z0) continue;
    through += inside(poly, a, b);
    if (through > SLACK) return true;
  }
  return false;
}

export class Discovery<T> {
  shown: T[] = [];
  private pool: T[] = [];
  private wait = 0;
  private lots: Lots;
  private at: (t: T) => XZ;
  constructor(lots: Lots, at: (t: T) => XZ) { this.lots = lots; this.at = at; }

  offer(pool: T[]) { this.pool = pool; this.wait = 0; }

  update(me: XZ, eye: XZ, dt: number) {
    if (!this.pool.length) { if (this.shown.length) this.shown = []; return this.shown; }
    if ((this.wait -= dt) > 0) return this.shown;
    this.wait = EVERY;
    const near: [T, number][] = [];
    for (const t of this.pool) {
      const d = dist(this.at(t), me);
      if (d < NEARBY) near.push([t, this.shown.includes(t) ? d - 5 : d]);
    }
    near.sort((m, n) => m[1] - n[1]);
    const tried: XZ[] = [], clear: T[] = [];
    let looked = 0;
    for (const [t] of near) {
      if (clear.length >= 3 || looked >= 12) break;
      const p = this.at(t);
      if (clear.some((c) => dist(this.at(c), p) < 30) || tried.some((q) => dist(q, p) < 3)) continue;
      looked++;
      if (hidden(this.lots, eye, p)) tried.push(p); else clear.push(t);
    }
    return (this.shown = clear);
  }
}
