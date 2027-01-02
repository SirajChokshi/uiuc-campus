
type P3 = [number, number, number];

export const LEVELS = { low: 9.85, high: 16.05, top: 18.8 };
export const EAVE = LEVELS.top - 0.25;
export const PAD = 0.05;
export const WELL = 0.9, NORTH = -1.98, SOUTH = 1.07;
export const MID = (NORTH + SOUTH) / 2, RUN = 0.8;
export const LANES: readonly (readonly [number, number])[] = [[-WELL, -0.04], [0.04, WELL]];
export const HALF = 2.05, DEEP = 2.1, CANOPY = 2.3, CANOPY_DEEP = 2.45;
export const SLAB = 0.12, DECK = 0.18, GUARD = 1.15, DOOR = 2.3;
export const LEG = 0.12, BASE = 2.3;

export interface Flight { dir: 1 | -1; x0: number; x1: number; y0: number; y1: number; n: number }
export interface Floor { x0: number; x1: number; z0: number; z1: number; y: number; t: number; kind: 'landing' | 'deck' }

const LOWER = 8, UPPER = 4;
const level = (k: number) => (k <= LOWER ? PAD + ((LEVELS.low - PAD) * k) / LOWER : LEVELS.low + ((LEVELS.high - LEVELS.low) * (k - LOWER)) / UPPER);

export const FLIGHTS: readonly Flight[] = Array.from({ length: LOWER + UPPER }, (_, k) => {
  const [x0, x1] = LANES[k & 1];
  return { dir: k & 1 ? -1 : 1, x0, x1, y0: level(k), y1: level(k + 1), n: k < LOWER ? 7 : 8 };
});
export const flightAt = (f: Flight, z: number) => f.y0 + ((f.y1 - f.y0) * (f.dir * (z - MID) + RUN)) / (2 * RUN);

export const FLOORS: readonly Floor[] = [
  ...FLIGHTS.flatMap((_, k): Floor[] => {
    if (k === LOWER - 1 || k === LOWER + UPPER - 1) return [];
    const south = !(k & 1);
    return [{ x0: -WELL, x1: WELL, z0: south ? MID + RUN : NORTH, z1: south ? SOUTH : MID - RUN, y: level(k + 1), t: SLAB, kind: 'landing' }];
  }),
  ...[LEVELS.low, LEVELS.high].flatMap((y): Floor[] => [
    { x0: -WELL, x1: WELL, z0: -DEEP, z1: MID - RUN, y, t: DECK, kind: 'deck' },
    { x0: -HALF, x1: -WELL, z0: -DEEP, z1: SOUTH, y, t: DECK, kind: 'deck' },
    { x0: WELL, x1: HALF, z0: -DEEP, z1: SOUTH, y, t: DECK, kind: 'deck' },
    { x0: -HALF, x1: HALF, z0: SOUTH, z1: DEEP, y, t: DECK, kind: 'deck' },
  ]),
];

const lane = (k: number) => (LANES[k][0] + LANES[k][1]) / 2, turn = (RUN + (SOUTH - NORTH) / 2) / 2, side = (WELL + LEG + HALF) / 2;
export function inClosedBay(x: number, y: number, z: number) {
  if (y >= LEVELS.low - DECK || Math.abs(x) > WELL + 0.05 || z < NORTH - 0.05 || z > SOUTH + 0.05) return false;
  if (z < MID - RUN) return false;
  if (z > MID + RUN) return y < FLIGHTS[0].y1 - SLAB;
  return y < flightAt(FLIGHTS[x < 0 ? 0 : 1], z) - 0.1;
}
export const BAND_TOWER_DOOR = [lane(0), NORTH - 0.55] as const;
const around = (y: number): P3[] => [[side, y, MID - turn], [side, y, (SOUTH + LEG + DEEP) / 2], [-0.3, y, (SOUTH + LEG + DEEP) / 2]];
export const WAY: readonly P3[] = [
  [lane(0), 0, -3.5], [lane(0), PAD, MID - turn],
  ...FLIGHTS.flatMap((f): P3[] => {
    const x = (f.x0 + f.x1) / 2;
    return [[x, f.y0, MID - f.dir * RUN], [x, f.y1, MID + f.dir * RUN], [x, f.y1, MID + f.dir * turn],
      ...(f.dir > 0 ? [[lane(1), f.y1, MID + turn] as P3] : f.y1 < LEVELS.high ? [[lane(0), f.y1, MID - turn] as P3] : [])];
  }),
  ...around(LEVELS.high),
];
export const LOWER_WAY: readonly P3[] = [[lane(1), LEVELS.low, MID - turn], ...around(LEVELS.low)];

export function towerFloor(x: number, z: number, y: number, gap = 0.8) {
  let best: number | null = null;
  for (const f of FLOORS) {
    if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1 || Math.abs(f.y - y) > gap) continue;
    gap = Math.abs(f.y - y); best = f.y;
  }
  for (const f of FLIGHTS) {
    if (Math.abs(z - MID) > RUN || x < f.x0 || x > f.x1) continue;
    const h = flightAt(f, z);
    if (Math.abs(h - y) < gap) { gap = Math.abs(h - y); best = h; }
  }
  return best;
}

const WEST_WAY: readonly (readonly P3[])[] = [LEVELS.low, LEVELS.high].map((y) => [[-side, y, MID - turn], [-side, y, (SOUTH + LEG + DEEP) / 2], [-0.3, y, (SOUTH + LEG + DEEP) / 2]]);
const lowAt = WAY.findIndex((q) => q[0] === LOWER_WAY[0][0] && q[1] === LEVELS.low && q[2] === LOWER_WAY[0][2]);
const WAYS: readonly (readonly P3[])[] = [
  WAY.slice(1),
  [...WAY.slice(1, lowAt), ...LOWER_WAY],
  [...WAY.slice(1, lowAt), [lane(0), LEVELS.low, MID - turn], ...WEST_WAY[0]],
  [...WAY.slice(1, -3), [lane(0), LEVELS.high, MID - turn], ...WEST_WAY[1]],
];

const SINK = 0.25;
function floorBelow(x: number, z: number, y: number) {
  let best: number | null = null;
  const take = (h: number) => { if (h <= y + SINK && (best === null || h > best)) best = h; };
  if (Math.abs(x) <= WELL && z >= NORTH && z <= MID - RUN) take(PAD);
  for (const f of FLOORS) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) take(f.y);
  const lx = Math.sign(x || -1) * Math.max(Math.abs(x), LANES[1][0]);
  for (const f of FLIGHTS) if (Math.abs(z - MID) <= RUN && lx >= f.x0 && lx <= f.x1) take(flightAt(f, z));
  return best as number | null;
}

export function wayDown(x: number, y: number, z: number): P3[] | null {
  if (y >= EAVE || inClosedBay(x, y, z)) return null;
  const inDoor = x > -WELL && x < 0 && z > NORTH - LEG && z < NORTH && y < DOOR;
  if (inDoor) z = NORTH;
  const floor = floorBelow(x, z, y);
  if (floor === null) return null;
  if (floor === PAD && z < MID - RUN) return [[x, PAD, z], [lane(0), PAD, MID - turn]];
  if (Math.abs(z - MID) < RUN && Math.abs(x) < LANES[1][0]) x = Math.sign(x || -1) * LANES[1][0];
  let best: P3[] | null = null, gap = Infinity;
  for (const way of WAYS) for (let i = 0; i + 1 < way.length; i++) {
    const a = way[i], b = way[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l = dx * dx + dz * dz;
    const t = l > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l)) : 0;
    const q: P3 = [a[0] + dx * t, a[1] + (b[1] - a[1]) * t, a[2] + dz * t], rise = Math.abs(q[1] - floor);
    if (rise > 0.6) continue;
    if (x * q[0] < 0 && Math.abs(z - MID) < RUN && Math.abs(x) < WELL) continue;
    if ((Math.abs(x) < WELL) !== (Math.abs(q[0]) < WELL) && z > MID - RUN && z < SOUTH) continue;
    if ((z > SOUTH) !== (q[2] > SOUTH) && Math.abs(x) < WELL && Math.abs(q[0]) < WELL) continue;
    const d = Math.hypot(q[0] - x, q[2] - z) + rise;
    if (d >= gap) continue;
    gap = d;
    best = [q, ...way.slice(0, i + 1).reverse().map((p): P3 => [p[0], p[1], p[2]])];
  }
  return best;
}
