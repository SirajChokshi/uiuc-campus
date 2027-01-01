import { ownRide } from '../../../core/peaceful-borrow/borrow.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Contract } from '../missions/gigs.ts';
import type { Job } from '../missions/jobs.ts';
import type { Plan, Step } from '../plan.ts';
import { keepWalker } from '../play-uniforms/gender.ts';
import { FARE } from './rider.ts';

const BRISK = 2.25;
const STROLL = 3.8;

export const rideFrom = (job: Job, plan: Plan | undefined, s: Step) => (plan ? job.deals.get?.(plan.steps[plan.steps.indexOf(s) + 1]) : undefined);

const hurried = (deal?: Contract) => deal?.soul?.rider === 'hurry';
const waits = new WeakMap<Actor, number>();

export const meetsCab = (deal: Contract | undefined, car: Vehicle | null | undefined) => hurried(deal) && !!car && Math.abs(car.speed) < 6;

export function hail(a: Actor, car: Vehicle, deal?: Contract) {
  keepWalker(a, FARE, deal?.who);
  const seat = car.cabin?.pick('fare', { from: a.position }), door = seat ? car.cabin!.doorAt(seat) : car.position;
  const far = Math.hypot(door.x - a.position.x, door.z - a.position.z);
  const run = hurried(deal) || far > BRISK * STROLL;
  const speed = Math.min(BRISK, Math.max(1.8, far / 2.4));
  waits.set(a, run ? Math.min(4.2, Math.max(3.2, far / 4 + 1.4)) : Math.max(3.2, far / speed + 1.8));
  return ownRide(a, car).enter!(car, { seat: 'passenger', role: 'fare', run: true, ...(run ? {} : { speed }) });
}

export const overdue = (a: Actor, t: number) => t > (waits.get(a) ?? 3.2);
