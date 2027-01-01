
import type { XZ } from '../core/data.ts';
import type { Ctx } from '../core/types.ts';
import { baked, type Any } from './api.ts';
import { fuel } from './recess-shapes.ts';

interface Baked { fittings: Any[]; stops: (Any | null)[]; accessible?: [number, number]; extras?: Any[] }
interface Frame { a: XZ; tx: number; tz: number; nx: number; nz: number }

export let KERB = 0, LANE = 0, OVERHANG = 0, SHOP_OUT = 0;
export const PUMP: Any = {}, SIZE: Any = {}, HOSE_OUT: Any = {}, BOARD: Any = {}, BOLLARDS: Any = {}, BUMPER: Any = {}, PAD: Any = {}, TOPPER: Any = {}, STOP: Any = {};
export const KNOWN: Record<string, { extras?: Any[] }> = {};
const TABLES: Record<string, Any> = { PUMP, SIZE, HOSE_OUT, BOARD, BOLLARDS, BUMPER, PAD, TOPPER, STOP };
let stations: Record<string, Baked> = {};

fuel.load = async (ctx: Ctx) => {
  const d = ctx.data as Any;
  if (d.fuelPlay || !d.fuel?.length) return;
  try { d.fuelPlay = await (await baked(ctx, 'recess/fuel.json')).json(); } catch (e) { console.warn('[recess] no gas station customers', e); }
};

export function fuelStations(d: Any): Any[] | undefined {
  const P = d.fuelPlay;
  if (!P) return undefined;
  ({ KERB, LANE, OVERHANG, SHOP_OUT } = P.sizes);
  for (const k in TABLES) Object.assign(TABLES[k], P.sizes[k]);
  stations = P.stations;
  for (const id in stations) if (stations[id].extras) KNOWN[id] = { extras: stations[id].extras };
  return d.fuel;
}

export const fittingsOf = (s: Any, i: Any) => stations[s.id].fittings[s.islands.indexOf(i)];
export const wheelStops = (s: Any): Any[] => stations[s.id].stops.map((w) => w ?? undefined);
export function accessibleStall(s: Any) {
  const a = stations[s.id].accessible;
  return a && { row: s.stalls[a[0]], k: a[1] };
}

export const storeOf = (b: Any) => b?.fuelStore;
export const shellOf = (s: Any) => s.shell;
export const yawOf = ([x, z]: XZ) => Math.atan2(x, z);
export const place = ({ at, yaw }: { at: XZ; yaw: number }, x: number, z: number): XZ => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [at[0] + x * c + z * s, at[1] - x * s + z * c];
};
export const onSide = (q: Frame, s: number, o = 0): XZ => [q.a[0] + q.tx * s + q.nx * o, q.a[1] + q.tz * s + q.nz * o];
export const inWing = (w: Frame, [x, z]: XZ): [number, number] => {
  const dx = x - w.a[0], dz = z - w.a[1];
  return [dx * w.tx + dz * w.tz, dx * w.nx + dz * w.nz];
};
