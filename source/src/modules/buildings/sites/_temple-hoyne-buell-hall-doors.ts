
import { claim } from '../realism/mf-craft-entry2-hook.ts';
import { edgeAB, pt2, type Door, type Edge, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';

export const MAIN_DOOR: XZ = [-62.05, 566.6];
export const MAIN_W = 2.68, MAIN_H = 2.54;

export const WEST_DOOR: XZ = [-97.75, 569.2], WEST_Y = 8.6;
export const SOUTH_DOOR: XZ = [-62.55, 632.75], SOUTH_Y = 8.92;
export const PAIR_W = 1.8, PAIR_H = 2.4;

export function reseat(o: Door, at: XZ, tx: number, tz: number, y: number, w: number, h: number) {
  const reach = w / 2 + 0.3;
  const e = edgeAB([at[0] - tx * reach, at[1] - tz * reach], [at[0] + tx * reach, at[1] + tz * reach]);
  const wall = { ...o.wall, e, runs: [{ s0: 0, s1: e.len, hide: -Infinity, own: false, clear: 20, street: false, g0: y, g1: y }], taken: [], fit: undefined, arc: undefined };
  Object.assign(o, { wall, s: reach, w, h, span: w + 0.5, ground: y, rise: 0, ramp: false, seat: undefined, room: undefined });
  claim(o, { draw() {} });
}

export function landing(e: Edge, Y: number, s0: number, s1: number, y: number, ground: (s: number, o: number) => number, look: Surf) {
  const os = [0, 1.2, 3.4], ss = [s0, s1], H = os.map((o, i) => ss.map((s) => (i < 2 ? y : ground(s, o) - 0.04)));
  const P = (i: number, j: number, d = 0): P3 => { const [x, z] = pt2(e, ss[j], os[i]); return [x, Y + H[i][j] + d, z]; };
  return (b: MeshBuf, solid = false) => {
    if (!solid) b.paint(look);
    for (const i of [1, 2]) {
      b.faceTo([P(i - 1, 0), P(i, 0), P(i, 1), P(i - 1, 1)], 0, 1, 0);
      if (!solid) for (const j of [0, 1]) b.faceTo([P(i - 1, j, -0.5), P(i, j, -0.5), P(i, j), P(i - 1, j)], (2 * j - 1) * e.tx, 0, (2 * j - 1) * e.tz);
    }
  };
}
