import type { XZ } from '../../../core/data.ts';
import { stairFlights, stairRect, type Item } from '../furnish.ts';
import { Grid, clamp, maxRect, rArea, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { HALF, type Plan, type PRoom } from '../plan.ts';
import { inwardOf } from './spacing.ts';

export function nooks(r: PRoom, known: Rect[]): Rect[] {
  if (r.area - rArea(r.inner) < 12) return [];
  const cell = Math.max(0.3, Math.sqrt(rArea(r.box) / 12000)), g = new Grid(r.box, cell, 0), m = new Uint8Array(g.n), out: Rect[] = [];
  g.fill(r.poly, (k) => (m[k] = 1));
  for (const q of [r.inner, ...known]) g.forRect(q, (k) => (m[k] = 0));
  for (let i = 0; i < 8 && out.length < 4; i++) {
    const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
    if (!q) break;
    const b = { x0: g.x0 + q[0] * cell, z0: g.z0 + q[1] * cell, x1: g.x0 + q[2] * cell, z1: g.z0 + q[3] * cell };
    if (rArea(b) < 9) break;
    if (Math.min(rw(b), rd(b)) >= 2.4) { out.push(b); for (let j = q[1]; j < q[3]; j++) m.fill(0, j * g.w + q[0], j * g.w + q[2]); continue; }
    const lying = rw(b) > rd(b), deep = Math.ceil(2.4 / cell);
    const mask = (i0: number, j0: number) => i0 >= 0 && j0 >= 0 && i0 < g.w && j0 < g.h && m[j0 * g.w + i0] === 1;
    const cut: number[] = [];
    for (let j = q[1]; j < q[3]; j++) for (let c = q[0]; c < q[2]; c++) {
      let run = 1;
      for (const s of [-1, 1]) for (let k = 1; lying ? mask(c, j + s * k) : mask(c + s * k, j); k++) run++;
      if (run < deep) cut.push(j * g.w + c);
    }
    for (const k of cut) m[k] = 0;
  }
  return out;
}

interface Way { at: XZ; n: XZ; half: number; deep: number; top: number }

function faceNear(r: PRoom, p: XZ, need: number): Pick<Way, 'at' | 'n'> | null {
  let best: (Pick<Way, 'at' | 'n'> & { d: number }) | null = null;
  for (const w of r.walls) {
    if (w.len < need) continue;
    const q = segDist(p[0], p[1], w.a, w.b), t = clamp(q.t * w.len, need / 2, w.len - need / 2);
    if (w.cuts.some((c) => c.t0 < t + need / 2 && c.t1 > t - need / 2) || (best && q.d >= best.d)) continue;
    const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF;
    best = { at: [w.a[0] + w.dx * t - w.dz * sg * off, w.a[1] + w.dz * t + w.dx * sg * off], n: [-w.dz * sg, w.dx * sg], d: q.d };
  }
  return best;
}

export class Ways {
  private ways: Way[] = [];
  keep: Rect[] = [];
  constructor(p: Plan, r: PRoom) {
    const links = p.links.filter((l) => l.room === r.i);
    if (links.length) {
      const stairs = stairFlights(p).filter((s) => s.link.room === r.i);
      for (const s of stairs) this.keep.push(stairRect(s, 0.4));
      if (!stairs.length) for (const l of links) {
        const f = faceNear(r, l.at, 2) ?? faceNear(r, l.spot, 1.4);
        if (!f) continue;
        const w: Way = { at: f.at, n: f.n, half: l.kind === 'elevator' ? 0.8 : 0.65, deep: 0.9, top: 2.15 };
        this.ways.push(w);
        this.keep.push(rectOf([-1, 1].flatMap((k) => [0, w.deep].map((d): XZ => [w.at[0] + w.n[0] * d + w.n[1] * w.half * k, w.at[1] + w.n[1] * d - w.n[0] * w.half * k]))));
      }
    }
    for (const d of r.doors) if (d.kind !== 'open' && d.kind !== 'window' && d.w <= 4) this.ways.push({ at: d.at, n: inwardOf(d, r.i), half: d.w / 2, deep: d.gap + 0.75, top: Math.min(2.05, Math.max(1.8, (d.h || 2.2) - 0.05)) });
  }
  blocks(b: Item) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    return this.ways.some((w) => {
      const [nx, nz] = w.n, dx = b.x - w.at[0], dz = b.z - w.at[1], ux = Math.abs(c * nx - s * nz), uz = Math.abs(s * nx + c * nz);
      const ed = (ux * b.w + uz * b.d) / 2, ea = (uz * b.w + ux * b.d) / 2, d = dx * nx + dz * nz, a = dx * nz - dz * nx;
      return b.y < w.top && d + ed > 0 && d - ed < w.deep && Math.abs(a) - ea < w.half;
    });
  }
  between(a: XZ, b: XZ) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-3) return false;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    return this.ways.some((w) => {
      if (Math.abs(w.n[0] * ux + w.n[1] * uz) > 0.3) return false;
      const dx = w.at[0] - a[0], dz = w.at[1] - a[1], t = dx * ux + dz * uz;
      return Math.abs(dx * uz - dz * ux) < 0.7 && t + w.half + 0.1 > 0 && t - w.half - 0.1 < len;
    });
  }
}
