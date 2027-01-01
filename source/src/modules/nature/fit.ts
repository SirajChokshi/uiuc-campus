import { inPolygon } from '../../core/geo.ts';
import type { Solid, Solids } from './volumes.ts';

const DIRS = 16, BANDS = 8, TURN = (Math.PI * 2) / DIRS;
const DC = Float64Array.from({ length: DIRS }, (_, i) => Math.cos(i * TURN)), DS = Float64Array.from({ length: DIRS }, (_, i) => Math.sin(i * TURN));

const GAP = 0.45;
export const EASE = 3;

export interface Profile { height: number; radius: number; reach: Float32Array }

export function profileOf(list: { pos: ArrayLike<number>; idx?: ArrayLike<number> }[]): Profile {
  const meshes = [...new Map(list.map((m) => [m.pos, m])).values()];
  let height = 0.1, radius = 0.1;
  for (const { pos: P } of meshes) for (let i = 0; i < P.length; i += 3) { height = Math.max(height, P[i + 1]); radius = Math.max(radius, Math.hypot(P[i], P[i + 2])); }
  const raw = new Float32Array(DIRS * BANDS), band = (y: number) => Math.max(0, Math.min(BANDS - 1, Math.floor((y / height) * BANDS)));
  const put = (b: number, x: number, z: number) => { for (let d = 0; d < DIRS; d++) { const v = x * DC[d] + z * DS[d], k = b * DIRS + d; if (v > raw[k]) raw[k] = v; } };
  for (const { pos: P, idx } of meshes) {
    for (let i = 0; i < P.length; i += 3) put(band(P[i + 1]), P[i], P[i + 2]);
    if (idx) for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const lo = band(Math.min(P[a + 1], P[b + 1], P[c + 1])), hi = band(Math.max(P[a + 1], P[b + 1], P[c + 1]));
      if (lo === hi) continue;
      for (const v of [a, b, c]) for (let k = lo; k <= hi; k++) if (k !== band(P[v + 1])) put(k, P[v], P[v + 2]);
    }
  }
  return { height, radius, reach: raw };
}

export const FIT = 8;

export const STOP = 20, OPEN = 40;
export const side = (give: number, stop: number) => Math.max(0, Math.min(1, give)) + 2 * Math.max(1, Math.min(1000, Math.floor(stop * STOP)));
export const giveOf = (v: number) => v - 2 * Math.floor(v / 2);
export const stopOf = (v: number) => (v >= 2 ? Math.floor(v / 2) / STOP : Infinity);

function pull(d: number, pos: number, neg: number, core: number, w: number) {
  const v = d >= 0 ? pos : neg, a = Math.abs(d), q = Math.floor(v / 2);
  let r = Math.min(a, core) + Math.max(a - core, 0) * (1 - (v - 2 * q) * w);
  if (q > 0) r = Math.min(r, q / STOP + (1 - w) * OPEN);
  return Math.sign(d) * r;
}

export function reshape(f: ArrayLike<number>, o: number, x: number, y: number, z: number): [number, number] {
  const c = f[o + 4], s = f[o + 5];
  if (c === 0 && s === 0) return [x, z];
  const t = Math.max(0, Math.min(1, (y - f[o + 6]) / EASE)), w = 1 - t * t * (3 - 2 * t), core = f[o + 7];
  const u = pull(x * c + z * s, f[o], f[o + 1], core, w), v = pull(z * c - x * s, f[o + 2], f[o + 3], core, w);
  return [u * c - v * s, u * s + v * c];
}

const SIDE = [0, Math.PI, Math.PI / 2, -Math.PI / 2];

export interface Standing { x: number; y: number; z: number; yaw: number; wide: number; tall: number }

export class Fitter {
  private near: Solid[] = [];
  private pts = new Float64Array(3 * 512);
  private order: number[] = [];
  private full = [0, 0, 0, 0];
  private lim = [0, 0, 0, 0];

  private reach(p: Profile, t: Standing, a: number, h0: number, h1: number) {
    const H = p.height * t.tall, b0 = Math.max(0, Math.floor(((h0 - 0.3) / H) * BANDS)), b1 = Math.min(BANDS - 1, Math.floor(((h1 + 0.3) / H) * BANDS));
    const q = (a + t.yaw) / TURN, d0 = ((Math.floor(q) % DIRS) + DIRS) % DIRS, d1 = (d0 + 1) % DIRS;
    let r = 0;
    for (let b = b0; b <= b1; b++) r = Math.max(r, p.reach[b * DIRS + d0], p.reach[b * DIRS + d1]);
    return r * t.wide;
  }

  fit(p: Profile, t: Standing, sets: readonly Solids[], out: Float32Array, o: number): number {
    out.fill(0, o, o + FIT);
    const R = p.radius * t.wide + GAP, H = p.height * t.tall, near = this.near;
    near.length = 0;
    for (const set of sets) set.within(t.x - R, t.z - R, t.x + R, t.z + R, near);
    if (!near.length) return 1;

    let n = 0, best = Infinity, angle = 0, top = 0;
    for (const s of near) {
      const h0 = s.lo - t.y, h1 = s.hi - t.y;
      if (h1 < 1 || h0 > H) continue;
      const b = s.b;
      if (t.x > b.minX && t.x < b.maxX && t.z > b.minZ && t.z < b.maxZ && inPolygon(s.poly, t.x, t.z)) {
        if (h0 < 2) return 0;
        continue;
      }
      const E = s.edges;
      for (let e = 0; e < E.length; e += 4) {
        const ax = E[e] - t.x, az = E[e + 1] - t.z, dx = E[e + 2] - E[e], dz = E[e + 3] - E[e + 1], l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const m = -(ax * dx + az * dz) / l2, mc = m < 0 ? 0 : m > 1 ? 1 : m, cx = ax + dx * mc, cz = az + dz * mc, d2 = cx * cx + cz * cz;
        if (d2 >= R * R) continue;
        const d = Math.sqrt(d2);
        if (this.reach(p, t, Math.atan2(cz, cx), h0, h1) + GAP <= d) continue;
        if (d < best) { best = d; angle = Math.atan2(dz, dx); }
        top = Math.max(top, h1);
        const off = Math.max(0, R * R - ((ax + dx * m) ** 2 + (az + dz * m) ** 2)), half = Math.sqrt(off / l2);
        const e0 = Math.max(0, m - half), e1 = Math.min(1, m + half), steps = Math.max(1, Math.ceil(((e1 - e0) * Math.sqrt(l2)) / 0.75));
        if ((n + steps + 2) * 3 > this.pts.length) { const g = new Float64Array(this.pts.length * 4); g.set(this.pts); this.pts = g; }
        const P = this.pts;
        P[n * 3] = cx; P[n * 3 + 1] = cz; P[n * 3 + 2] = d2; n++;
        for (let k = 0; k <= steps; k++) {
          const f = e0 + ((e1 - e0) * k) / steps, x = ax + dx * f, z = az + dz * f;
          P[n * 3] = x; P[n * 3 + 1] = z; P[n * 3 + 2] = x * x + z * z; n++;
        }
      }
    }
    if (!n) return 1;

    const free = top + 0.4 < H - EASE * 0.5, ceil = free ? top + 0.4 : H + 50;
    const c = Math.cos(angle), s = Math.sin(angle), full = this.full, lim = this.lim;
    for (let k = 0; k < 4; k++) lim[k] = full[k] = this.reach(p, t, angle + SIDE[k], 0, ceil);

    const P = this.pts, order = this.order;
    order.length = n;
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((i, j) => P[i * 3 + 2] - P[j * 3 + 2]);
    for (const i of order) {
      const u = P[i * 3] * c + P[i * 3 + 1] * s, v = P[i * 3 + 1] * c - P[i * 3] * s, a = u >= 0 ? 0 : 1, b = v >= 0 ? 2 : 3;
      const du = Math.max(0.1, Math.abs(u) - GAP), dv = Math.max(0.1, Math.abs(v) - GAP);
      if (du >= lim[a] - 0.02 || dv >= lim[b] - 0.02) continue;
      if (du / full[a] >= dv / full[b]) lim[a] = du; else lim[b] = dv;
    }

    let worst = 1, core = 0.6;
    for (let k = 0; k < 4; k++) if (lim[k] < full[k]) { worst = Math.min(worst, lim[k] / full[k]); core = Math.min(core, lim[k] * 0.6); }
    if (worst > 0.999) return 1;
    const all = Math.max(0.72, Math.min(1, 0.5 + worst));
    for (let k = 0; k < 4; k++) {
      const want = Math.min(lim[k], full[k] * all), span = full[k] - core;
      out[o + k] = span > 1e-3 ? Math.max(0, Math.min(1, (full[k] - want) / span)) : 0;
    }
    out[o + 4] = c; out[o + 5] = s; out[o + 6] = ceil; out[o + 7] = core;
    return free ? 1 : 1 - (1 - all) * 0.6;
  }
}
