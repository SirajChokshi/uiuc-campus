import type { Vehicle } from '../api.ts';
import type { JackBeat, JackView, Plan, Style, WayIn } from './api.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

let way: { v: Vehicle; w: WayIn; left: number } | null = null;
const plans = new WeakMap<object, Plan>();
let live: JackView | null = null;

export const keepWay = (v: Vehicle, w: WayIn | null) => { if (w && coverMayWalk(v)) way = { v, w, left: 12 }; else if (way?.v === v) way = null; };
export const keptWay = (v: Vehicle): WayIn | null => (way?.v === v && coverMayWalk(v) ? way.w : null);
export const ageWay = (dt: number) => { if (way && (way.left -= dt) < 0) way = null; };

export const keepPlan = (v: Vehicle, p: Plan | null) => { if (p && !coverTheftOff()) plans.set(v, p); else plans.delete(v); };
export const keptPlan = (v: Vehicle): Plan | null => (coverTheftOff() ? null : plans.get(v) ?? null);

export const jacking = () => (coverTheftOff() ? null : live);
export const showJack = (j: JackView | null) => { live = coverTheftOff() ? null : j; };
export const OUT = 0.95;
const FREE: Record<Style, number> = { haul: 2.15, yield: 2.2, pushed: 2.1, scramble: 0 };

const FLEE: Record<Style, number> = { haul: 1.9, yield: 2.0, pushed: 1.62, scramble: 0 };
let fleeing: JackView | null = null;
export const letFlee = (j: JackView | null) => { fleeing = j; };

export const jackHolds = (v: Vehicle) => !!live && live.v === v && live.t < (live === fleeing ? FLEE : FREE)[live.plan.style];

export function tell(j: JackView, beat: JackBeat) { if (coverTheftOff()) return; j.ctx.events.emit('vehicle:carjack', { vehicle: j.v, beat, plan: j.plan, side: j.side }); }

export function climbRate(v: Vehicle) {
  if (!live || live.v !== v || live.t >= 2.4) return 1;
  if (live.plan.style === 'scramble' || live.rate < 1) return live.rate;
  if (live.rate > 1 && live.t < OUT) return Math.max(3, live.rate);
  return live.t >= OUT ? Math.max(live === fleeing ? 4 : 2, live.rate) : live.rate;
}
