import type { Vehicle } from '../../../vehicles/api.ts';
import type { Fire, FireService, VehicleBurn } from '../api.ts';
import { burnVehicle, endVehicle, rehearseWith, vehicleExtras, vehicleFire, vehicleVent } from './index.ts';
import { clamp } from './kit.ts';
import { fuelOf } from './layout.ts';

export interface EngineFire {
  damage: number;
  steam: number; smoke: number;
  shade: number;
  heat: number;
  age: number;
  clear: number; share: number; bias: number;
  vx: number; vz: number; floor: number;
  leanX: number; leanZ: number; side: number;
  pipe: number; priority: number; time: number;
  spawned: { steam: number } | null;
  dt: number;
}

export const engineFire = (): EngineFire => ({
  damage: 0, steam: 0, smoke: 0, shade: 0.05, heat: 0, age: 0, clear: 0, share: 1, bias: 0, vx: 0, vz: 0, floor: 0, leanX: 0, leanZ: 0, side: 0, pipe: 0, priority: 0, time: NaN, spawned: null, dt: 0,
});

const burn: VehicleBurn = { damage: 0, heat: 0, smoke: 0, steam: 0, soot: 0, age: 0, clear: 0, share: 1, bias: 0, vx: 0, vz: 0, floor: 0 };
const at = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 1, z: 0 }, vel = { x: 0, y: 0, z: 0 };

const sootOf = (shade: number) => clamp(1.03 - shade * 2.4);

export const lickHeat = (lick: number, now: number, id: number) =>
  lick > 0 ? (0.45 + 0.3 * lick) * (0.85 + 0.15 * Math.sin(now * 1.7 + id) + 0.07 * Math.sin(now * 4.3)) : 0;

export function burnEngine(fire: FireService | null, v: Vehicle, e: EngineFire): Fire | null {
  if (!fire) return null;
  if (e.steam + e.smoke + e.heat + e.pipe <= 0.005) { endVehicle(fire, v); return null; }
  burn.damage = e.damage; burn.heat = e.heat; burn.smoke = e.smoke; burn.steam = e.steam; burn.soot = sootOf(e.shade);
  burn.age = e.age; burn.clear = e.clear; burn.share = e.share; burn.bias = e.bias; burn.vx = e.vx; burn.vz = e.vz; burn.floor = e.floor;
  const had = vehicleExtras(fire, v);
  if (had) had.time = e.time;
  const f = burnVehicle(fire, v, burn), x = f && vehicleExtras(fire, v);
  if (f && e.spawned) e.spawned.steam += f.steam * 10 * e.dt;
  if (x) { x.time = e.time; x.leanX = e.leanX; x.leanZ = e.leanZ; x.side = e.side; x.pipe = e.pipe; x.priority = e.priority; }
  return f;
}

export function endEngine(fire: FireService | null, v: Vehicle, now = false) { if (fire) endVehicle(fire, v, now); }

export function puffEngine(fire: FireService | null, v: Vehicle, pick: number, radius: number, density: number, shade: number, steam: number, vx: number, vz: number, floor: number) {
  if (!fire || !vehicleVent(fire, v, pick, at, dir)) return false;
  vel.x = vx; vel.z = vz;
  fire.smoke(at, { radius, dir: { ...dir }, velocity: { ...vel }, density, soot: sootOf(shade), steam, linger: 0.6, floor });
  return true;
}

export function igniteEngine(fire: FireService | null, v: Vehicle, vx: number, vz: number, floor: number) {
  if (!fire || !vehicleVent(fire, v, 0, at, dir)) return null;
  fire.burst(at, { fuel: fuelOf(v), radius: clamp(v.size.x * 0.5, 0.5, 1.1), dir: { ...dir }, velocity: { x: vx, y: 0, z: vz }, floor });
  vehicleFire(fire, v)?.flare(0.8);
  return at;
}

rehearseWith((fire, v) => {
  const e = engineFire();
  e.damage = e.heat = e.smoke = 1; e.dt = 1 / 30; e.spawned = { steam: 0 };
  igniteEngine(fire, v, 0, 0, 0);
  puffEngine(fire, v, 0.5, 0.5, 1, 0.1, 0, 0, 0, 0);
  for (let i = 0; i < 5; i++) { e.age = e.time = i * 0.5; burnEngine(fire, v, e); }
  endEngine(fire, v, true);
});
