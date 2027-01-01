import { apply, quadK, type Fin } from '../infra/bridges/geo.ts';
import { COVER, FRINGE, MIX_SOIL, vert } from '../infra/earthworks/shared.ts';
import type { Sink } from '../infra/types.ts';
import { clamp, hash2, lerp, noise, smooth } from '../util.ts';
import type { Creek } from './build.ts';
import { styleFor } from './kit/ext-banks.ts';
import { quad, surface } from './lining.ts';
import type { Finish } from './types.ts';

export interface PiledFace {
  path: { at(u: number): { x: number; z: number; nx: number; nz: number; tx: number; tz: number } };
  water(u: number): number;
  top(u: number): number;
  crest?(u: number): number;
  bank?(u: number): number;
  shade?(u: number): number;
  seed: number;
  base?: number;
}
export interface Piling { fold: number; least: number; bank: number; steel: Fin;
    step?: number }

const TURF: Finish = { layer: 'turf', ground: 'grass' };
const SOIL: Finish = { layer: 'earth', tint: 0xdcd6cc, k: 0.85, wear: 0 };
const OVER = 0.02, RISE = 0.04, HANG = 0.1;
const BARE = [[0.3, 0.62], [0.05, 0.42], [0.12, 0.5]];

const at = (f: PiledFace, u: number, y: number, w: number) => { const p = f.path.at(u); return [p.x + p.nx * w, y, p.z + p.nz * w]; };

export function bareAt(f: PiledFace, u: number, kept?: (u: number) => boolean | number) {
  let lo = 0, hi = 0;
  for (let i = -2; i <= 2; i++) { const b = BARE[clamp(Math.round(+(kept?.(u + i * 0.8) ?? 0)), 0, 2)]; lo += b[0] / 5; hi += b[1] / 5; }
  const g = u + (f.base ?? 0), n = 0.65 * noise(g / 3.2, f.seed, 41) + 0.35 * noise(g / 1.1, f.seed, 42);
  return lerp(lo, hi, smooth(0.25, 0.75, n)) + (hash2(Math.round(g * 2), f.seed, 43) - 0.5) * 0.3 * (hi - lo);
}

export function rimsOf(c: Creek, P: Piling) {
  const blend = styleFor(c).ground === 'blend';
  return (o: Sink, f: PiledFace, u0: number, u1: number, kept?: (u: number) => boolean | number, ends: [boolean, boolean] = [false, false]) => piledRim(o, c, f, P, blend && o.quality !== 'low', u0, u1, kept, ends);
}

function piledRim(o: Sink, c: Creek, f: PiledFace, P: Piling, blend: boolean, u0: number, u1: number, kept: ((u: number) => boolean | number) | undefined, ends: [boolean, boolean]) {
  const near = !o.lod, base = f.base ?? 0, W = P.fold + OVER;
  const top = (u: number) => Math.max(f.water(u) + P.least, f.top(u));

  const k = apply(o.flat, P.steel, 0.8), m = Math.max(1, Math.ceil((u1 - u0) / (near ? Math.max(5, 3 * (P.step ?? 0)) : 10)));
  const tone = (u: number) => (f.shade?.(u) ?? 1) * (0.85 + 0.3 * noise((u + base) / 3, 9, f.seed));
  for (let i = 0; i < m; i++) {
    const a = lerp(u0, u1, i / m), b = lerp(u0, u1, (i + 1) / m), A = top(a) + RISE, B = top(b) + RISE, p = f.path.at((a + b) / 2), ta = tone(a), tb = tone(b);
    quadK(k, [at(f, a, A, W), at(f, b, B, W), at(f, b, B, -W), at(f, a, A, -W)], [0, 1, 0], [ta, tb, tb * 0.9, ta * 0.9]);
    if (!near) continue;
    quadK(k, [at(f, a, A - HANG, W), at(f, b, B - HANG, W), at(f, b, B, W), at(f, a, A, W)], [p.nx, 0, p.nz], [ta * 0.7, tb * 0.7, tb * 0.9, ta * 0.9]);
    if (o.near) quadK(apply(o.fine(p.x, p.z), P.steel, 0.8), [at(f, a, A - HANG, W), at(f, b, B - HANG, W), at(f, b, B - HANG, -W), at(f, a, A - HANG, -W)], [0, -1, 0], [0.5, 0.5, 0.4, 0.4]);
  }
  if (near) for (const e of [0, 1]) if (ends[e]) {
    const u = e ? u1 : u0, y = top(u) + RISE, p = f.path.at(u), d = e ? 1 : -1;
    quadK(k, [at(f, u, y - HANG, W), at(f, u, y - HANG, -W), at(f, u, y, -W), at(f, u, y, W)], [p.tx * d, 0, p.tz * d], [0.6, 0.6, 0.8, 0.8]);
  }

  const soft = near && blend, n = Math.max(1, Math.ceil((u1 - u0) / (near ? P.step ?? 1.6 : 10)));
  const row = (u: number) => {
    const T = top(u), R = f.crest?.(u) ?? T, D = f.bank?.(u) ?? P.bank, p = f.path.at(u);
    const j = near ? (noise((u + base) / 1.7, f.seed, 8) - 0.5) * 0.12 : 0;
    const d0 = near ? W - 0.05 : -W, d1 = Math.max(d0 + 0.1, D * 0.6), d2 = Math.max(d1 + 0.15, D + 0.15), d3 = d2 + 0.75;
    const c2 = at(f, u, 0, -d2), c3 = at(f, u, 0, -d3);
    const y0 = T + RISE - 0.015, y2 = Math.max(c.grade(c2[0], c2[2]), R) + 0.03, y1 = Math.max(y0, lerp(T, R, 0.75) + j), y3 = c.grade(c3[0], c3[2]) - 0.05;
    const y = (d: number) => (d <= d1 ? lerp(y0, y1, (d - d0) / (d1 - d0)) : d <= d2 ? lerp(y1, y2, (d - d1) / (d2 - d1)) : lerp(y2, y3, (d - d2) / (d3 - d2)));
    const slope = (d: number) => {
      const s = d < d1 ? (y1 - y0) / (d1 - d0) : d < d2 ? (y2 - y1) / (d2 - d1) : (y3 - y2) / (d3 - d2), l = Math.hypot(s, 1);
      return [p.nx * s / l, 1 / l, p.nz * s / l];
    };
    const edge = clamp(W + bareAt(f, u, kept), d0 + 0.04, d2 - 0.3);
    const ds = near ? [d0, edge, Math.min(d2 - 0.05, Math.max(edge + 0.25, (edge + d2) / 2)), d2, d3] : [d0, d2, d3];
    const pts = ds.map((d) => at(f, u, y(d), -d));
    const ns = ds.map((d, i) => (i >= ds.length - 2 || !near ? Array.from(o.world.g.t.normal(pts[i][0], pts[i][2])) : slope(d)));
    const lay = (name: string, e: number) => {
      const q = pts[e], N = ns[e], v = 64 + Math.hypot(ds[e] - d0, q[1] - y0), light = 0.8 + 0.2 * noise(q[0] / 2.2, q[2] / 2.2, 5);
      return vert(o.own(name), q[0], q[1], q[2], N[0], N[1], N[2], u + base, v, MIX_SOIL, [0.9, 0.65, 0.3][e], 0, e < 2 ? 1 : 0, light);
    };
    return { pts, ns, lawn: +(kept?.(u) ?? 0), core: soft ? [lay(COVER, 0), lay(COVER, 1)] : [], rim: soft ? [lay(FRINGE, 1), lay(FRINGE, 2)] : [] };
  };
  let A = row(u0);
  for (let i = 1; i <= n; i++) {
    const B = row(lerp(u0, u1, i / n));
    if (soft) for (const [name, a, b] of [[COVER, A.core, B.core], [FRINGE, A.rim, B.rim]] as [string, number[], number[]][]) {
      const m = o.own(name);
      m.up(a[0], b[0], b[1]); m.up(a[0], b[1], a[1]);
    }
    for (let j = soft ? 1 : 0; j + 1 < A.pts.length; j++) {
      const Q = [A.pts[j], B.pts[j], B.pts[j + 1], A.pts[j + 1]], soil = j === 0 && (near || B.lawn !== 1);
      quad(surface(o, soil ? SOIL : TURF, Q[0][0], Q[0][2]), Q, [0, 1, 0], Q.map((v) => [v[0], v[2]]), [A.ns[j], B.ns[j], B.ns[j + 1], A.ns[j + 1]]);
    }
    A = B;
  }
}
