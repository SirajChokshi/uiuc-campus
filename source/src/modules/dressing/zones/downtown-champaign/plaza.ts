import type { XZ } from '../../../../core/data.ts';
import { solid } from '../../kit.ts';
import { MAP_BOARD } from './art.ts';
import { curbedBed, strung } from './common.ts';
import { CEDAR, IRON, concretePlanter, plinthBench, pot, swingCanopy, tableSet } from './pieces.ts';
import { Frame, type Planner } from './place.ts';
import { totem } from './works.ts';

const BLUE = solid(0x2f6fa8, { rough: 0.4, metal: 0.4 }), ORANGE = solid(0xc9622a, { rough: 0.4, metal: 0.3 });
const TOP = solid(0xa59c8c, { rough: 0.5 }), CHARCOAL = solid(0x3a3d40, { rough: 0.6 }), SEAT = [{ w: 1.0, h: 0.8, d: 0.8 }];

export function downtownPlaza(P: Planner) {
  const w = P.wall('osm:relation/18243721', -0.95, -0.32, 40);
  if (!w) return;
  const flipped = w.a[1] < w.b[1], at = (u: number, o: number): XZ => w.at(flipped ? w.len - u : u, o);
  const fr = (u: number, o: number, turn = 0) => new Frame(...at(u, o), w.yaw + turn);
  const Q = Math.PI / 2, line = (...p: [number, number][]) => p.map(([u, o]) => at(u, o));

  curbedBed(P, line([20.5, 10.6], [24, 11.5], [27.8, 12.2]).reverse(), 1.35, { seat: true, tone: 0 });
  curbedBed(P, line([32.8, 12.4], [36.8, 12.7], [40.8, 12.3]).reverse(), 1.45, { seat: true, tone: 1 });
  curbedBed(P, line([28.5, 20.2], [32, 21.4], [35.6, 22.6], [38.2, 24.2]), 2.0, { seat: true, tone: 3 });
  curbedBed(P, line([19.8, 17.6], [22, 17.6], [23.6, 17.2]), 1.35, { seat: true, tone: 2 });

  strung(P, line([18.2, 4.0], [22.5, 9.6], [27.2, 4.6], [34.6, 11.3], [35.2, 4.4], [39.4, 11.1], [44.2, 7.0], [26.4, 10.6], [29.0, 19.0], [34.0, 20.6], [39.0, 23.4]),
    [[0, 1], [1, 2], [0, 7], [2, 7], [2, 3], [7, 8], [3, 8], [3, 9], [3, 4], [7, 4], [4, 5], [5, 9], [5, 10], [5, 6], [4, 6]], { h: 4.6, clear: { door: 1 }, every: 4 });

  const seats: [number, number, number][] = [[20.6, 7.2, 2], [23.6, 7.6, 4], [26.8, 9.4, 2], [33.0, 7.4, 4], [36.6, 9.8, 2], [38.8, 6.8, 4], [42.3, 9.2, 2], [31.6, 10.0, 2]];
  seats.forEach(([u, o, n], i) => P.put('cafe-table', fr(u, o, i * 0.7), 1.7, n > 2 ? 1.7 : 0.9,
    (k) => tableSet(k, { chairs: n, square: i % 3 === 1, frame: IRON, top: TOP, seat: i % 3 === 2 ? CEDAR : IRON, parasol: n > 2 ? [0xc9a878, 0xe6dcc4] : undefined }),
    { seek: 1, collide: SEAT }));

  ([[32.6, 18.6, BLUE, Q + 0.2], [35.8, 19.6, ORANGE, Q - 0.25], [29.4, 8.6, ORANGE, 0.2], [22.0, 15.2, BLUE, 0], [41.2, 19.6, ORANGE, 0.6]] as const).forEach(([u, o, c, t]) =>
    P.put('lounge-table', fr(u, o, t), 1.7, 0.9, (k) => tableSet(k, { frame: c, top: c }), { seek: 1, collide: SEAT }));

  P.put('swings', fr(46.3, 25.4, Math.PI - 0.1), 6.4, 2.2, (k) => swingCanopy(k, 2), { seek: 2, r: 0.5, lamps: [{ at: [0, 2.7, -1], power: 1.2, range: 8 }],
    collide: [{ z: 0.1, w: 4.8, h: 1, d: 0.7 }, ...[-3, 0, 3].map((x) => ({ x, z: 0.7, w: 0.4, h: 3, d: 0.4 }))] });
  P.put('planter', fr(46.2, 27.0, -0.1), 4.6, 1.0, (k) => concretePlanter(k, 4.6, 1.0, 0.55, 'prairie'), { seek: 1, tight: true, h: 0.6 });
  P.put('bench', fr(38.5, 3.0), 2.6, 0.6, (k) => plinthBench(k, 2.6, true), { seek: 2.5, h: 0.5, clear: { door: 1 } });
  P.put('planter', fr(51.5, 10.5, 0.5), 3, 1.1, (k) => concretePlanter(k, 3, 1.1, 0.6, 'prairie'), { seek: 2, lane: 1, h: 0.6 });
  P.put('planter', fr(44.8, 3.2), 2.6, 1.0, (k) => concretePlanter(k, 2.6, 1.0, 0.6, 'cottage', 1), { seek: 2, h: 0.6 });

  P.put('totem', fr(11.5, 8.0, Q - 0.4), 1.15, 0.45, (k) => totem(k, MAP_BOARD), { seek: 2, lane: 0.9, h: 2.5 });
  P.put('planter', fr(5.5, 7.6, -0.35), 2.6, 1.0, (k) => concretePlanter(k, 2.6, 1.0, 0.6, 'bloom', 0), { seek: 1.5, lane: 1, h: 0.6 });
  P.put('planter', fr(13, 13.8, 0.5), 2.4, 1.0, (k) => concretePlanter(k, 2.4, 1.0, 0.5, 'cottage', 2), { seek: 1.5, lane: 1, h: 0.5 });
  for (const [u, o] of [[26.9, 2.2], [31.3, 2.2]]) P.put('pot', fr(u, o), 0.9, 0.9, (k) => pot(k, 0.42, 0.8, CHARCOAL, 'grass'), { seek: 0.5, h: 0.8, clear: { door: 0.9 } });
}
