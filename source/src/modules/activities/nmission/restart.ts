import type { XZ } from '../../../core/data.ts';
import { wrapAngle } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { Activity, Plan } from '../plan.ts';
import type { Director } from '../session.ts';

interface Try { a: Activity; from: XZ; yaw: number; seed: string; outdoors: boolean; retried: boolean }
export interface Back { at: XZ; yaw: number; ride: boolean; leave: boolean }

const starts = new Map<string, { at: XZ; yaw: number; how: 'ride' | 'own' | 'foot'; placed: boolean }>();

export function noteStart(d: Director, t: Try | undefined, plan: Plan, seated: boolean) {
  if (!t || !t.a.dynamic || (t.retried && starts.has(t.seed))) return;
  const v = plan.vehicle, car = d.car();
  if (starts.size > 20) starts.delete(starts.keys().next().value!);
  if (v?.seat) {
    const at: XZ = seated && car ? [car.position.x, car.position.z] : v.at;
    starts.set(t.seed, { at, yaw: seated && car ? car.yaw : v.yaw, how: 'ride', placed: !!plan.from && t.outdoors });
  } else starts.set(t.seed, { at: t.from, yaw: t.yaw, how: car ? 'own' : 'foot', placed: !!plan.from });
}

const light = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

export function wayBack(d: Director, t: Try): Back | null | undefined {
  const s = t.a.dynamic ? starts.get(t.seed) : undefined;
  if (!s) return undefined;
  if (s.placed) return null;
  const car = d.car(), far = dist(d.here(), s.at);
  if (s.how === 'ride') {
    const turned = !!car && Math.abs(wrapAngle(car.yaw - s.yaw)) > 0.35;
    return d.indoors() || far > 4 || turned ? { at: s.at, yaw: s.yaw, ride: true, leave: false } : null;
  }
  if (s.how === 'foot' && car && !light(car) && t.outdoors) return { at: s.at, yaw: s.yaw, ride: false, leave: true };
  return undefined;
}

export function clearWay(d: Director, b: Back | undefined) {
  if (!b) return;
  const { vehicles, traffic } = d.ctx.services;
  if (b.leave) vehicles?.exit();
  if (b.ride) traffic?.clear?.(b.at[0], b.at[1], 12);
}
