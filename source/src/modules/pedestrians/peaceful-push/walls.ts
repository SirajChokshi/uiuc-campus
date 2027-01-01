import type { Physics } from '../../../core/physics.ts';
import { mayHarm } from '../../../core/peaceful-vehicles.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';
import { LiveWalls } from './live.ts';

interface V3 { x: number; y: number; z: number }
export interface Walls {
  backTo: { x: number; z: number };
  liveClear(sim: Sim, x: number, y: number, z: number, tx: number, tz: number, skin?: number): boolean;
  holdAtWall(sim: Sim, p: V3, ox: number, oz: number, v?: V3): boolean;
  wayClear(sim: Sim, p: V3, x: number, z: number): boolean;
  wayBack(sim: Sim, key: object, p: V3, x: number, z: number, loose: boolean, dt: number): number;
  guardWalkers(sim: Sim): void;
  holdNext(a: Agent): void;
}

const found = (() => {
  try { return Object.values(import.meta.glob<Partial<Walls>>(['../peaceful-walls/out.ts', '../peaceful-walls/walkers.ts'], { eager: true })); } catch { return []; }
})();

const backTo = { x: 0, z: 0 };
const live = new WeakMap<object, LiveWalls>();

export function useLiveWalls(sim: Sim, ph: Physics | undefined) {
  if (!ph?.world || live.has(sim)) return;
  const w = new LiveWalls(ph), world = (sim as unknown as { world: { walled?(a: V3, b: V3): boolean } }).world, was = world.walled;
  live.set(sim, w);
  if (was) world.walled = (a, b) => was(a, b) || (!mayHarm() && w.freshBetween(a, b));
}
const walls: Walls = {
  backTo,
  liveClear: (sim, x, y, z, tx, tz, skin = 0.25) => {
    const w = live.get(sim), d = Math.hypot(tx - x, tz - z);
    return !w || d < 1e-4 || w.room(x, y, z, (tx - x) / d, (tz - z) / d, d + skin) >= d + skin;
  },
  holdAtWall: () => false,
  wayClear: (sim, p, x, z) => {
    const o = sim.obs, n = Math.ceil(Math.hypot(x - p.x, z - p.z) / 0.15);
    if (o.crossesWall(p.x, p.z, x, z)) return false;
    let free = !o.hits(p.x, p.z, 0.2);
    for (let i = 1; i <= n; i++) {
      const hit = o.hits(p.x + ((x - p.x) * i) / n, p.z + ((z - p.z) * i) / n, 0.2);
      if (hit && free) return false;
      if (!hit) free = true;
    }
    return true;
  },
  wayBack: (_sim, _key, _p, x, z) => { walls.backTo.x = x; walls.backTo.z = z; return 1; },
  guardWalkers: () => {},
  holdNext: () => {},
};

export const useWalls = (...l: Partial<Walls>[]) => {
  for (const w of l) for (const k of Object.keys(walls) as (keyof Walls)[]) if (w[k]) Object.assign(walls, { [k]: w[k] });
};
useWalls(...found);

export const liveClear = (...a: Parameters<Walls['liveClear']>) => walls.liveClear(...a);
export const holdAtWall = (...a: Parameters<Walls['holdAtWall']>) => walls.holdAtWall(...a);
export const wayClear = (...a: Parameters<Walls['wayClear']>) => walls.wayClear(...a);
export const guardWalkers = (sim: Sim) => walls.guardWalkers(sim);
export const holdNext = (a: Agent) => walls.holdNext(a);
export const nextBack = () => walls.backTo;
export const wayBack = (...a: Parameters<Walls['wayBack']>) => walls.wayBack(...a);
