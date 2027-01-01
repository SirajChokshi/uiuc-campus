import type { XZ } from '../../../core/data.ts';
import type { Terrain } from '../terrain.ts';
import { clamp, dist, lerp } from '../util.ts';
import { heads, planted, type Cuts, type Edge } from './plan.ts';
import { cellY } from './shape.ts';

export interface Soup { pos: Float32Array; idx: Uint32Array }
export interface Built { floor: Soup; walls: Soup }

const LIP = 0.06;

class Tris {
  v: number[] = []; i: number[] = [];
  poly(p: number[][]) {
    const k = this.v.length / 3, a = p[0];
    for (const q of p) this.v.push(q[0], q[1], q[2]);
    for (let j = 1; j + 1 < p.length; j++) {
      const b = p[j], c = p[j + 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      if (Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) > 1e-6) this.i.push(k, k + j, k + j + 1);
    }
  }
  quad(a: number[], b: number[], c: number[], d: number[]) { this.poly([a, b, c, d]); }
  done(): Soup { return { pos: new Float32Array(this.v), idx: new Uint32Array(this.i) }; }
}

interface Run extends Edge { len: number; dx: number; dz: number }

function split(e: Edge): Edge[] {
  const d0 = e.hi[0] - e.lo[0], d1 = e.hi[1] - e.lo[1], m = 0.76;
  if (!e.inner || (d0 > m) === (d1 > m) || dist(e.a, e.b) < 1) return [e];
  const k = clamp((m - d0) / (d1 - d0), 0.1, 0.9), p: XZ = [lerp(e.a[0], e.b[0], k), lerp(e.a[1], e.b[1], k)], lo = lerp(e.lo[0], e.lo[1], k), hi = lerp(e.hi[0], e.hi[1], k);
  return [{ ...e, b: p, lo: [e.lo[0], lo], hi: [e.hi[0], hi] }, { ...e, a: p, lo: [lo, e.lo[1]], hi: [hi, e.hi[1]] }];
}

function runs(list: Edge[]): Run[] {
  const out: Run[] = [];
  const guard = (e: Edge, k: number) => e.hi[k] - e.lo[k] > 0.75;
  for (const whole of list) for (const e of split(whole)) {
    const len = dist(e.a, e.b), dx = (e.b[0] - e.a[0]) / len, dz = (e.b[1] - e.a[1]) / len, p = out[out.length - 1];
    if (p && p.cut === e.cut && p.inner === e.inner && dist(p.b, e.a) < 0.02 && p.dx * dx + p.dz * dz > 0.9999
      && Math.abs(p.lo[1] - e.lo[0]) < 0.02 && Math.abs(p.hi[1] - e.hi[0]) < 0.02 && (guard(p, 0) && guard(p, 1) && guard(e, 0) && guard(e, 1))
      && Math.abs((p.lo[1] - p.lo[0]) / p.len - (e.lo[1] - e.lo[0]) / len) < 0.01) {
      if (p.len + len < 24 && Math.abs((p.hi[1] - p.hi[0]) / p.len - (e.hi[1] - e.hi[0]) / len) < 0.02) { p.b = e.b; p.lo = [p.lo[0], e.lo[1]]; p.hi = [p.hi[0], e.hi[1]]; p.len += len; continue; }
    }
    out.push({ ...e, len, dx, dz });
  }
  return out;
}

export function buildCuts(C: Cuts, group: number, t: Terrain): Built {
  const floor = new Tris(), walls = new Tris();
  for (const c of C.list) {
    if (c.group !== group || c.build === 'model') continue;
    for (const h of heads(C, c, C.grade, 0.8, -0.1)) {
      const P = (s: number, o: number, up: number) => { const x = h.at[0] + h.u[0] * s - h.u[1] * o, z = h.at[1] + h.u[1] * s + h.u[0] * o; return [x, up > 0 ? h.y + 0.01 : Math.min(h.y, t.at(x, z)) - 0.01, z]; };
      floor.quad(P(-0.05, -c.hw, 1), P(-0.05, c.hw, 1), P(0.8, c.hw, 0), P(0.8, -c.hw, 0));
    }
    for (const { cell: q, cut, own } of C.parts) if (cut === c) for (const p of own) floor.poly(p.map((v) => [v[0], cellY(q, v[0], v[1]), v[1]]));
  }

  for (const r of runs(C.edges.filter((e) => e.cut.group === group))) {
    const c = r.cut, kind = c.spec.wall ?? 'concrete';
    if (c.build === 'model' || kind === 'none') continue;
    const drop = Math.max(r.hi[0] - r.lo[0], r.hi[1] - r.lo[1]);
    if (drop < 0.05) continue;
    const P = (u: number, o: number, y: number) => [r.a[0] + r.dx * u + r.nx * o, y, r.a[1] + r.dz * u + r.nz * o];
    const mid = P(r.len / 2, -0.3, 0), above = r.inner ? C.at(mid[0], mid[2])?.cut ?? c : c, want = above.spec.rail;
    const shallow = Math.min(r.hi[0] - r.lo[0], r.hi[1] - r.lo[1]);
    const guarded = want !== 'none' && kind !== 'bank' && (r.inner ? shallow > 0.7 && !planted(above) && !planted(c) && r.len > 0.3 : drop > 0.75);
    const rail = guarded ? want ?? 'rail' : 'none', rh = Math.min(r.inner ? 1.05 : 9, clamp(above.spec.railHeight ?? (rail === 'parapet' ? 0.9 : rail === 'balustrade' ? 0.85 : 1.05), 0.2, 2.2));
    const top = guarded ? rh : r.inner ? 0 : LIP;

    if (kind === 'bank') {
      const w0 = Math.min(6, (r.hi[0] - r.lo[0]) * 1.6), w1 = Math.min(6, (r.hi[1] - r.lo[1]) * 1.6);
      const q = [P(0, w0, r.lo[0]), P(r.len, w1, r.lo[1]), P(r.len, -0.2, r.hi[1] + 0.02), P(0, -0.2, r.hi[0] + 0.02)];
      floor.poly(q);
      continue;
    }
    walls.quad(P(0, 0, r.lo[0] - 0.1), P(r.len, 0, r.lo[1] - 0.1), P(r.len, 0, r.hi[1] + top), P(0, 0, r.hi[0] + top));
    if (guarded) walls.quad(P(-0.05, -0.1, r.hi[0]), P(r.len + 0.05, -0.1, r.hi[1]), P(r.len + 0.05, -0.1, r.hi[1] + top), P(-0.05, -0.1, r.hi[0] + top));
  }
  return { floor: floor.done(), walls: walls.done() };
}
