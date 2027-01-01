
import type { XZ } from '../../../core/data.ts';
import { clamp } from '../util.ts';
import type { Diamond } from './trails-plan.ts';

const Q = Math.SQRT1_2, QUARTER = Math.PI / 4;
const apart = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3;
const fromLines = (x: number, y: number): XZ => [(x + y) * Q, (x - y) * Q];

class Trace {
  pts: XZ[] = [];
  fine: number;
  constructor(fine: number) { this.fine = fine; }
  arc(cx: number, cy: number, r: number, a0: number, a1: number) {
    const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / clamp(r * 0.16, 0.12, 1.2) * this.fine));
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; this.pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    return this;
  }
  intoArc(edge: number, m: number, r: number, f: number) {
    const cy = edge + f, cx = m + Math.sqrt((r - f) ** 2 - (m - cy) ** 2), a = Math.atan2(cy - m, cx - m);
    return this.arc(cx, cy, f, -Math.PI / 2, a).arc(m, m, r, a, QUARTER);
  }
  ring(): XZ[] {
    const half = this.pts.map(([x, y]) => fromLines(x, y)).filter((p, i, l) => !i || apart(p, l[i - 1]));
    return [...half, ...half.slice(1, -1).reverse().map(([a, s]): XZ => [a, -s])];
  }
}

export interface Infield { base: number; mound: number; arc: number; home: number }

export function infieldEdge({ base, mound, arc, home }: Infield, fine = 1): XZ[] {
  const k = base / 27.43, edge = -2.4 * k, f = 1.6 * k;
  const cy = edge - f, cx = Math.sqrt((home + f) ** 2 - cy * cy), a = Math.atan2(cy, cx);
  return new Trace(fine).arc(0, 0, home, -3 * QUARTER, a).arc(cx, cy, f, a + Math.PI, Math.PI / 2).intoArc(edge, mound * Q, arc, 5.5 * k).ring();
}

export function infieldGrass(base: number, scoop: number, home: number, fine = 1): XZ[] {
  const k = base / 27.43, c = 0.92 * k, f = 0.7 * k, t = new Trace(fine);
  const B = base, C: [number, number, number][] = [[0, 0, home], [B, 0, scoop], [B, B, scoop], [0, B, scoop]];
  const reach = (r: number) => Math.sqrt((r + f) ** 2 - (c + f) ** 2);
  C.forEach(([ox, oy, r], i) => {
    const turn = i * 2 * QUARTER, ux = Math.round(Math.cos(turn)), uy = Math.round(Math.sin(turn));
    const P = (u: number, v: number): XZ => [ox + ux * u - uy * v, oy + uy * u + ux * v];
    const e = reach(r), d = reach(C[(i + 1) % 4][2]), a = Math.atan2(c + f, e), b = Math.PI - Math.atan2(c + f, d);
    t.arc(ox, oy, r, turn + Math.PI / 2 - a, turn + a);
    t.arc(...P(e, c + f), f, turn + a + Math.PI, turn + 1.5 * Math.PI);
    t.arc(...P(B - d, c + f), f, turn + 1.5 * Math.PI, turn + b + Math.PI);
  });
  const out = t.pts.map(([x, y]) => fromLines(x, y));
  return out.filter((p, i) => apart(p, out[(i + 1) % out.length]));
}

export function skinEdge(base: number, centre: number, arc: number, fine = 1): XZ[] {
  const side = Math.max(3, base * 0.22), k = base / 18.29, r = 6.5 * k, c = r - side;
  return new Trace(fine).arc(c, c, r, -3 * QUARTER, -Math.PI / 2).intoArc(-side, centre * Q, arc, 6 * k).ring();
}

export const MOUND = { r: 2.74, h: 0.27, rubber: 0.46, top: 0.7 };

const rimFrom = (ua: number) => { const b = MOUND.top * ua; return Math.sqrt(b * b + MOUND.r ** 2 - MOUND.top ** 2) - b; };

export function moundAt(a: number, s: number) {
  const { r: R, h, top } = MOUND;
  if (a * a + s * s >= R * R) return 0;
  const da = a - top, d = Math.hypot(da, s);
  if (d < 1e-6) return h;
  const ua = da / d, us = s / d;
  const inner = (Math.abs(ua / 0.5) ** 3 + Math.abs(us / 0.85) ** 3) ** (-1 / 3);
  if (d <= inner) return h;
  const rim = rimFrom(ua);
  const t = clamp((d - inner) / (rim - inner), 0, 1), e = 0.3;
  const fell = t < e ? (t * t) / (2 * e) : t < 1 - e ? t - e / 2 : 1 - e - ((1 - t) ** 2) / (2 * e);
  return h * (1 - fell / (1 - e));
}

export interface Mound { x: number; z: number; dx: number; dz: number }

export function moundDistance(base: number, skinned: boolean) { return skinned ? 13.1 * (base / 18.29) : 18.44 * (base / 27.43); }

export function moundOf(d: Diamond): Mound | null {
  if (!d.mound) return null;
  const m = moundDistance(d.base, d.skinned);
  return { x: d.home[0] + d.dx * m, z: d.home[1] + d.dz * m, dx: d.dx, dz: d.dz };
}

export function moundHeight(m: Mound, x: number, z: number) {
  const ex = x - m.x, ez = z - m.z;
  return ex > MOUND.r || ex < -MOUND.r || ez > MOUND.r || ez < -MOUND.r ? 0 : moundAt(ex * m.dx + ez * m.dz, ez * m.dx - ex * m.dz);
}

const REACH = [0, 0.14, 0.2, 0.26, 0.33, 0.42, 0.52, 0.62, 0.72, 0.82, 0.91, 1];
export function moundGrid(n: number, step = 1): XZ[][] {
  const out: XZ[][] = [];
  for (let i = 0; i < REACH.length; i += step) {
    const t = i + step >= REACH.length ? 1 : REACH[i], ring: XZ[] = [];
    for (let j = 0; j < (t ? n : 1); j++) {
      const ua = Math.cos((j / n) * Math.PI * 2), us = Math.sin((j / n) * Math.PI * 2), far = rimFrom(ua) * t;
      ring.push([MOUND.top + ua * far, us * far]);
    }
    out.push(ring);
  }
  return out;
}
