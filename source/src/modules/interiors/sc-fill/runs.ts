
import type { Plan, PRoom, Wall } from '../plan.ts';

export interface Run { lo: number; hi: number; shift: number }
export interface Beam { at: number; a: number; b: number; upright: boolean }
export interface Runs {
  run(w: Wall, r: PRoom): Run;
  beams(r: PRoom, want: number, upright: boolean, deep: number, both: boolean): Beam[];
}

const plans = new WeakMap<Plan, Runs>(), rooms = new WeakMap<PRoom, Runs>();
export function holdRuns(P: Plan, runs: Runs) { plans.set(P, runs); for (const r of P.rooms) rooms.set(r, runs); }
export const runsOf = (P: Plan) => plans.get(P);
export const runsIn = (r: PRoom) => rooms.get(r);
