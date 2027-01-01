
import type { RoofPlan } from '../roof.ts';
import { holds, slopeOf, yOn, type Slope } from '../realism/roofwork-slope.ts';
import type { Edge, Model, P3 } from './_api.ts';

const W = -302.4, E = -291.5, N = -636.1, S = -626.4;
const CX = (W + E) / 2, CZ = (N + S) / 2, RUN = (S - N) / 2, RISE = 3.0, K = RISE / RUN;
export const DORMER = { half: 1.6, over: 0.2, wall: RISE - 1.6 * K, drop: 0.2 * K, side: RUN - 1.6 };
const G = DORMER.half, O = DORMER.over;

export function measuredRoof(m: Model) {
  const d = m.detail?.[0];
  if (!d || m.detail!.length !== 1) return;
  const old = d.roof, y = m.masses[0].y1;
  const P = (x: number, z: number, h = 0): P3 => [x, y + h, z];
  const rw = W + RUN, re = E - RUN, Rw = P(rw, CZ, RISE), Re = P(re, CZ, RISE);
  const nw = P(W, N), ne = P(E, N), se = P(E, S), sw = P(W, S);
  const faces: P3[][] = [[nw, ne, Re, Rw], [nw, Rw, sw]];
  const walls: RoofPlan['walls'] = [], ridges: [P3, P3][] = [[Rw, Re]];

  const dormer = (ox: number, oz: number, ux: number, uz: number, a: P3, b: P3, A?: P3, B?: P3) => {
    const vx = -uz, vz = ux;
    const Q = (u: number, v: number, h: number): P3 => P(ox + ux * u + vx * v, oz + uz * u + vz * v, h);
    const wall = (p: P3, q: P3, nu: number, nv: number, pts: P3[]) => {
      const len = Math.hypot(q[0] - p[0], q[2] - p[2]);
      const e: Edge = { a: [p[0], p[2]], b: [q[0], q[2]], len, tx: (q[0] - p[0]) / len, tz: (q[2] - p[2]) / len, nx: ux * nu + vx * nv, nz: uz * nu + vz * nv };
      walls.push({ e, pts });
    };
    const low = DORMER.wall, lip = low - DORMER.drop, r0 = Q(0, 0, RISE), r1 = Q(RUN - G, 0, RISE);
    const [l, r] = [-1, 1].map((s) => ({ s, foot: Q(G, s * G, low), base: Q(RUN, s * G, 0), top: Q(RUN, s * G, low), lip: Q(RUN + O, s * (G + O), lip), tail: Q(G + O, s * (G + O), lip) }));
    for (const { s, foot, base, top, lip: out, tail } of [l, r]) {
      faces.push([r0, r1, out, tail]);
      const [inner, outer] = s < 0 ? [A, a] : [B, b];
      faces.push(inner ? [r0, foot, base, outer, inner] : [r0, foot, base, outer]);
      wall(foot, base, 0, s, [foot, base, top]);
    }
    faces.push([r1, l.lip, r.lip]);
    wall(l.base, r.base, 1, 0, [l.base, r.base, r.top, l.top]);
    ridges.push([r0, r1]);
  };
  dormer(re, CZ, 1, 0, ne, se);
  dormer(CX, CZ, 0, 1, se, sw, Re, Rw);

  const slopes = faces.map(slopeOf).filter((s): s is Slope => !!s);
  d.roof = {
    ...old, eave: y, top: y + RISE, faces, walls, ridges, withGable: undefined,
    heightAt: (x, z) => { let h = y; for (const s of slopes) if (holds(s, x, z)) h = Math.max(h, yOn(s, x, z)); return h; },
  };
  d.gables = undefined;
}
