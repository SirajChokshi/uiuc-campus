import type { LiveBus } from '../fleet.ts';
import type { Vehicle } from '../../vehicles/api.ts';

const FIRM = 6;
const BRAKE = 5;
const CALM = 8;

interface Shock { left: number; calm: number }
const shocks = new WeakMap<LiveBus, Shock>();

export function shake(b: LiveBus, force: number, by: Vehicle | undefined, ridden: boolean) {
  if (!by || force < FIRM || by.kind === 'bike' || by.kind === 'scooter') return;
  const old = shocks.get(b);
  if (old && old.calm > 0) return;
  const wait = ridden ? 5 : Math.min(16, 11 + (force - FIRM) * 0.5);
  if (b.trip.dwelling) { b.dwell = Math.max(b.dwell, wait); return; }
  shocks.set(b, { left: wait, calm: 0 });
}

export const shaken = (b: LiveBus) => (shocks.get(b)?.left ?? 0) > 0;

export const settleDown = (b: LiveBus) => { shocks.delete(b); };

export function steady(b: LiveBus, dt: number, before: number) {
  const s = shocks.get(b);
  if (!s) return;
  if (s.left <= 0) { if ((s.calm -= dt) <= 0) shocks.delete(b); return; }
  if (before > 0.05) {
    b.v = Math.min(b.v, Math.max(0, before - BRAKE * dt));
    b.acc = Math.min(b.acc, -BRAKE);
    return;
  }
  b.v = 0; b.acc = 0;
  if ((s.left -= dt) <= 0) s.calm = CALM;
}
