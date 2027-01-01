import type { Path } from '../graph.ts';
import { turnsOf } from '../packs/story/rules.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const FLEE = 5, TIRE = 3.5;

export function roomToRun(spots: number[], road: Path) {
  const n = spots.length, want = road.length - 270;
  if (n < 4 || spots[n - 1] <= want) return spots;
  const turns = turnsOf(road);
  for (let s = Math.max(want, spots[n - 2] + 55); s < spots[n - 1]; s += 10) {
    if (turns.every((t) => s < t.s - 28 || s > t.s + 22)) { spots[n - 1] = s; break; }
  }
  return spots;
}

export function fleeSpeed(t: number, pursuer: number, behind: number, room: number) {
  if (room < 5) return 0;
  const mine = Math.max(0, pursuer);
  const flee = clamp(mine + (14 - behind) * 0.8 + 0.5, 9, 32);
  const k = clamp((t - FLEE) / TIRE, 0, 1);
  const tired = Math.max(0, clamp(mine * 0.6, 5, 11) - Math.max(0, t - FLEE - TIRE) * 1.5);
  return Math.min(flee + (tired - flee) * k, Math.sqrt(16 * Math.max(0, room - 3)));
}

export function truckPace(want: number, soon: boolean, gap: number, pursuer: number) {
  return soon && gap > 0 && gap < 100 ? Math.max(want, clamp(pursuer + 5, 16, 30)) : want;
}

export function fleeSide(t: number, ahead: number, truckSide: number) {
  const weave = 1 + Math.sin(t * 1.1) * 1.8;
  return Math.abs(ahead) < 14 ? (truckSide > 0 ? Math.min(weave, truckSide - 3.4) : Math.max(weave, truckSide + 3.4)) : weave;
}
