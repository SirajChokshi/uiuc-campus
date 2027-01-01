import { crosswalkPaint } from '../exterior/crosswalk-pack.ts';
import type { Street } from '../layout.ts';
import { Mesh } from '../mesh.ts';
import { L } from '../surfaces.ts';
import { clamp } from '../util.ts';
import { BRICK, characterOf } from './roadwear-plan.ts';

export const PAINT_BASE = 8192, PAINT_SPAN = 64;
export const REACH = [0.06, 0.1, 0.15, 0.25, 0.3, 9];

const KEPT = 0.5, GAIN = 1.3;

export function wornPaint(g: Mesh, st: Street, draw: () => void) {
  const C = characterOf(st), lw = st.laneW, ground = clamp(C.kind, 0, BRICK);
  if (st.prof || lw <= 0) return draw();
  const wear = clamp(C.age * 0.8 + C.use * 0.3 - 0.05, 0, 1), age = Math.round(wear * 7);
  const kept = Math.round(wear * KEPT * 7);
  const gauge = Math.round(clamp((Math.min(0.82, lw * 0.26) / lw - 0.22) / 0.015, 0, 3));
  const cu = PAINT_BASE + 32 + (Math.min(11, C.count) + 12 * gauge) * PAINT_SPAN, cv = (reach: number, old: number) => PAINT_BASE + 32 + (old + 8 * ground + 32 * reach) * PAINT_SPAN;
  const ln = st.e.line, put = Mesh.prototype.drape, crossing = crosswalkPaint(st, C);
  g.drape = function (poly: number[][]) {
    if (this.layer !== L.paint || poly.length < 3) return put.call(this, poly);
    let mx = 0, mz = 0;
    for (const p of poly) { mx += p[0] / poly.length; mz += p[1] / poly.length; }
    const s = ln.probeAll(mx, mz).s, [cx, cz, dx, dz] = ln.at(s);
    const marked = this.bias >= 6 ? crossing(poly, mx, mz, s) : null;
    if (marked) return put.call(this, marked);
    let reach = REACH.length - 1, ax = 0, az = 0, mid = 0, shape = this.bias < 6 ? 2 : 1;
    if (poly.length === 4) {
      const e0 = [poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]], e1 = [poly[3][0] - poly[0][0], poly[3][1] - poly[0][1]];
      const l0 = Math.hypot(e0[0], e0[1]), l1 = Math.hypot(e1[0], e1[1]), [e, l] = l0 < l1 ? [e0, l0] : [e1, l1];
      if (l > 1 && Math.max(l0, l1) > 2.5) shape = 2;
      if (l > 0.05 && l <= 0.7) {
        const alongRoad = Math.abs((e[0] * dx + e[1] * dz) / l) < 0.7;
        if (shape !== 2) shape = alongRoad && l < 0.32 ? 0 : 1;
        ax = e[0] / l; az = e[1] / l; mid = mx * ax + mz * az;
        reach = 0;
        for (let i = 1; i < REACH.length - 1; i++) if (Math.abs(REACH[i] - l / 2) < Math.abs(REACH[reach] - l / 2)) reach = i;
      }
    }
    const k = reach < REACH.length - 1 ? (2 * REACH[reach]) / (Math.abs((poly[2][0] - poly[0][0]) * ax + (poly[2][1] - poly[0][1]) * az) || 1) : 1, stripe = shape === 0 && poly[0][2] !== poly[0][0], base = cv(reach, stripe ? kept : age);
    const c = this.c, lift = stripe && Math.abs(c[0] - c[2]) < 0.2 * c[0];
    if (lift) this.c = [Math.min(255, c[0] * GAIN), Math.min(255, c[1] * GAIN), Math.min(255, c[2] * GAIN)];
    put.call(this, poly.map((p) => [p[0], p[1], cu + shape * 48 * PAINT_SPAN + clamp(((p[1] - cz) * dx - (p[0] - cx) * dz - C.left) / lw, -30, 30), base + (ax || az ? (p[0] * ax + p[1] * az - mid) * k : 0), p[4]]));
    this.c = c;
  };
  try { draw(); } finally { delete (g as { drape?: unknown }).drape; }
}
