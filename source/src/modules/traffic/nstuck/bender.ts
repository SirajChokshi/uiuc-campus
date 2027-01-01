import type { Vehicle } from '../../vehicles/api.ts';
import type { Behavior } from '../behavior/behavior.ts';
import { queueOf } from '../behavior/lane.ts';
import type { Mood } from '../behavior/mood.ts';
import type { Aftermath } from '../behavior/personality.ts';
import { CAR, type Hit } from '../graph.ts';
import { sample } from '../path.ts';
import type { Sim } from '../sim.ts';

const VIOLENT = 22;
const HURT = 60;

const P = sample();

export const wrecked = (impact: number, health: number) => impact > VIOLENT || health < HURT;

export function rejoin(sim: Sim, v: Vehicle, waited: number): Hit | null {
  const { x, z } = v.position, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
  let best: Hit | null = null, low = Infinity;
  for (const h of sim.g.near(x, z, 7, CAR, (e) => (e.roam & CAR) !== 0)) {
    h.lane.path.at(h.s, P);
    const c = P.dx * fx + P.dz * fz;
    if (c < -0.2) continue;
    const cost = h.dist + (1 - c) * 4;
    if (cost < low) { low = cost; best = h; }
  }
  if (!best) return null;
  const room = waited > 3 ? 5.5 : 8;
  for (const o of queueOf(best.lane)) if (Math.abs(o.s - best.s) < (o.s < best.s ? room : 8) + o.hl) return null;
  return best;
}

export function collect(life: Behavior, m: Mood, next: Aftermath): Aftermath {
  if (next === 'rage') return next;
  const now = life.sim.time;
  if (next === 'carryOn') {
    if (m.t.nerve < 0.6 && life.rng() < 0.5) m.boost = now + 8;
    return next;
  }
  m.boost = now + 8;
  m.hazards = now + 5;
  return 'carryOn';
}
