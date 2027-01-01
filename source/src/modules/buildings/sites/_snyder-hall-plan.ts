
import type { XZ } from '../../../core/data.ts';

export const CENTRE: XZ = [-676.5, 586.1];
export const BAY = 3.66;
export const b = (n: number) => Math.round(n * BAY * 1000) / 1000;

export const OUT_Z = b(6.1), END_X = b(8.67), FACE_X = b(8.88), TOWER_X = b(9.15);
export const COURT_X = b(5.3), COURT_Z = b(2.8);
export const T0 = b(3), T1 = b(4);
export const PASS_X = b(1.5), VEST_X = b(7.45), VEST_Z = 5.8;
export const NORTH_Z = OUT_Z * -1 + 0.75;

export const STOREY = 2.85, SOFFIT = 2.8, DECK = 11.6, CROWN = 12.0;
export const SILL0 = 4.25, WIN_H = 1.6;
export const sillAt = (f: number) => SILL0 + f * STOREY;

const mirror = (half: XZ[]): XZ[] => [...half, ...[...half].reverse().map(([x, z]): XZ => [-x, z])];

export const UPPER: XZ[][] = [
  mirror([[END_X, -OUT_Z], [END_X, -T1], [TOWER_X, -T1], [TOWER_X, -T0], [FACE_X, -T0], [FACE_X, T0], [TOWER_X, T0], [TOWER_X, T1], [END_X, T1], [END_X, OUT_Z]]),
  [[-COURT_X, -COURT_Z], [COURT_X, -COURT_Z], [COURT_X, COURT_Z], [-COURT_X, COURT_Z]],
];
export const NORTH: XZ[] = mirror([[END_X, -OUT_Z], [END_X, -T1], [TOWER_X, -T1], [TOWER_X, -T0], [VEST_X, -T0], [VEST_X, -VEST_Z], [COURT_X, -VEST_Z], [COURT_X, -COURT_Z]])
  .flatMap((p, i, l): XZ[] => (i === 0 ? [[b(8.5), NORTH_Z], [b(8.5), -OUT_Z], p] : i === l.length - 1 ? [p, [-b(8.5), -OUT_Z], [-b(8.5), NORTH_Z]] : [p]));
export const SOUTHEAST: XZ[] = [[PASS_X, COURT_Z], [COURT_X, COURT_Z], [COURT_X, VEST_Z], [VEST_X, VEST_Z], [VEST_X, T0], [TOWER_X, T0], [TOWER_X, T1], [END_X, T1], [END_X, OUT_Z], [PASS_X, OUT_Z]];
export const SOUTHWEST: XZ[] = SOUTHEAST.map(([x, z]): XZ => [-x, z]);

export interface Entry { at: XZ; out: XZ; name: string; main?: boolean; service?: boolean }
const DX = b(6.95), DZ = 15.3;
export const ENTRIES: Entry[] = [
  { at: [-PASS_X, DZ], out: [1, 0], name: 'South passage, west door', main: true },
  { at: [PASS_X, DZ], out: [-1, 0], name: 'South passage, east door' },
  { at: [-DX, -VEST_Z], out: [0, 1], name: 'West breezeway, north door' },
  { at: [-DX, VEST_Z], out: [0, -1], name: 'West breezeway, south door' },
  { at: [DX, -VEST_Z], out: [0, 1], name: 'East breezeway, north door' },
  { at: [DX, VEST_Z], out: [0, -1], name: 'East breezeway, south door' },
  { at: [b(-6), NORTH_Z], out: [0, -1], name: 'Receiving room door', service: true },
];

export const COLUMNS: XZ[] = [];
for (const sx of [-1, 1]) {
  for (const x of [5.5, 6.5]) for (const z of [-1, 0, 1]) COLUMNS.push([sx * b(x), b(z)]);
  for (const x of [7.6, 8.68]) for (const z of [-2, -1, 0, 1, 2]) COLUMNS.push([sx * b(x), b(z)]);
  for (const z of [3, 4, 4.93, 5.93]) COLUMNS.push([sx * b(0.5), b(z)]);
}
for (let i = -7.5; i <= 7.5; i++) COLUMNS.push([b(i), -OUT_Z + 0.36]);

export const PAVED: [number, number, number, number][] = [
  [-PASS_X, COURT_Z, PASS_X, OUT_Z],
  [-b(8.5), -OUT_Z, b(8.5), NORTH_Z],
  ...[-1, 1].flatMap((s): [number, number, number, number][] => {
    const r = (x0: number, z0: number, x1: number, z1: number): [number, number, number, number] => [Math.min(s * x0, s * x1), z0, Math.max(s * x0, s * x1), z1];
    return [r(COURT_X, -VEST_Z, VEST_X, VEST_Z), r(VEST_X, -T0, FACE_X, T0)];
  }),
];

export const toWorld = ([x, z]: XZ): XZ => [Math.round((CENTRE[0] + x) * 1000) / 1000, Math.round((CENTRE[1] + z) * 1000) / 1000];
