

export interface Sill { at: [number, number]; y: number; width: number;   up?: boolean;   turn?: boolean }

export interface Seat {
  y: number;
  doors: Sill[];
}

const door = (x: number, z: number, y: number, width: number, up = false): Sill => ({ at: [x, z], y, width, ...(up && { up }) });

export const OBSERVATORY = 'osm:way/137475356', BARN = 'osm:way/402079645', CHURCH = 'osm:way/236498128';

export const SEATS: Record<string, Seat> = {
  'osm:way/137918171': { y: 6.385, doors: [
    door(191.34, 307.07, 6.4, 2.4), door(226.67, 325.91, 6.391, 1.8), door(213.86, 338.79, 6.302, 1.2), door(192.83, 260.94, 6.262, 1.8),
    door(222.36, 338.74, 6.21, 1.2), door(226.5, 301.51, 6.447, 1.2), door(181.61, 331.81, 6.465, 1.8),
  ] },
  [OBSERVATORY]: { y: 7.8, doors: [
    door(91.8, 245.68, 7.8, 0.92), door(94.47, 246.78, 7.8, 0.9), door(80.28, 252.19, 7.8, 0.9), door(91.81, 261.65, 7.8, 0.9), door(115.17, 264.71, 6.3, 1.26),
  ] },
  [BARN]: { y: 11.43, doors: [
    door(306.86, 1504.4, 14.4, 1.91, true), door(316, 1495.26, 14.4, 1.6, true), door(316, 1513.54, 11.46, 2.4), door(322.12, 1497.61, 11.415, 0.95),
  ] },
  'osm:way/138383849': { y: 13.3, doors: [
    door(-905.5, 1524.2, 13.389, 1.4), door(-904.7, 1527.5, 13.358, 1.4), door(-902.1, 1505, 13.293, 1.4), door(-905.4, 1504.5, 13.226, 1.4),
    { ...door(-786.2, 1582.1, 12.942, 1.4), turn: true }, door(-742.2, 1570.2, 12.965, 1.4), door(-731.8, 1536.8, 13.425, 1.4),
  ] },
  [CHURCH]: { y: 3.935, doors: [door(1599.4, -327, 4.75, 2.3), door(1576, -323.5, 3.935, 1.8), door(1607.5, -339, 3.239, 1)] },
  'osm:way/175628244': { y: 3.12, doors: [door(669.71, 204.71, 3.122, 1.1), door(670.51, 210.26, 3.114, 1.06)] },
  'osm:way/245340111': { y: 2.745, doors: [door(-961.5, -798.4, 2.758, 1.8), door(-948.2, -811, 2.726, 1.4)] },
  'osm:way/886105660': { y: 1.172, doors: [door(-1155.98, -310.05, 1.172, 1.8)] },
  'osm:relation/9918015': { y: 2.273, doors: [door(455.84, -1005.21, 2.273, 1.8)] },
  'osm:way/621492905': { y: 2.16, doors: [door(-1077, 91.2, 2.16, 1.76)] },
};

export const sillAt = (s: Seat, at: readonly number[]) => s.doors.find((d) => Math.hypot(d.at[0] - at[0], d.at[1] - at[1]) < 0.3);
