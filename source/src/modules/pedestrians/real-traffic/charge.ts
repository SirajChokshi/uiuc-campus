import type { Ped } from '../api.ts';

interface Charge { push: number; until: number; seen: number }
const marks = new WeakMap<Ped, Charge>();
const INSIST = 0.06, HOLD = 1.5;

export const mark = (ped: Ped, on: boolean) => { if (on) { if (!marks.has(ped)) marks.set(ped, { push: 0, until: -1, seen: 0 }); } else marks.delete(ped); };
export const charged = (ped: Ped) => { const c = marks.get(ped); return !!c && c.seen < c.until; };

export function charging(ped: Ped, ahead: number, left: number, steer: number, help: number, speed: number, now: number) {
  const c = marks.get(ped);
  if (!c) return false;
  const dt = Math.min(0.1, Math.max(0, now - c.seen));
  c.seen = now;
  if (now < c.until) return true;
  const at = speed >= 5 && ahead > 0 && ahead < 16 && Math.abs(left) < 2 && Math.abs(steer) > 0.3 && (steer * help < 0 || steer * left > 0.1);
  c.push = at ? c.push + dt : Math.max(0, c.push - dt * 0.25);
  if (c.push < INSIST) return false;
  c.push = 0; c.until = now + HOLD;
  return true;
}
