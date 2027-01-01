import type { Vehicle } from '../api.ts';
import type { Style } from '../carin/api.ts';
import { jacking } from '../carin/state.ts';
import { frame } from '../roadlife/state.ts';
import { otherSeat } from './squeeze.ts';

type P2 = { x: number; z: number };

const CLEAR: Record<Style, number> = { haul: 1.35, yield: 1.6, pushed: 0.7, scramble: 0 };
const FLED = 0.9;
const PATIENCE = 4;
const ROOM = 0.9;

const waited = new WeakMap<object, number>();

export function inTheWay(v: Vehicle, at: P2) {
  const j = jacking();
  if (!j || j.v !== v) return false;
  const style = j.plan.style, side = Math.sign(frame(v, at.x, at.z)[0]);
  if (style === 'scramble') return side === j.side && j.t < FLED && Math.hypot(at.x - j.driver.x, at.z - j.driver.z) < ROOM + 0.4;
  const thief = style === 'pushed' ? -j.side : j.side;
  return side === thief && j.t < CLEAR[style];
}

export function giveWay(v: Vehicle, who: object, index: number, at: P2, door: (index: number) => P2 | null, slide: boolean): number | 'wait' | null {
  const t = waited.get(who);
  if (t !== undefined) {
    if (t < PATIENCE && inTheWay(v, at) && Math.abs(v.speed || 0) < 0.6) return 'wait';
    waited.delete(who);
    return null;
  }
  if (!inTheWay(v, at)) return null;
  const j = jacking()!;
  const over = slide ? otherSeat(v, who, index, (i) => { const p = door(i); return !!p && !inTheWay(v, p) && Math.hypot(p.x - j.driver.x, p.z - j.driver.z) > ROOM; }, true) : null;
  if (over) return over.index;
  waited.set(who, 0);
  return 'wait';
}

export function waitsTurn(who: object, dt: number) {
  const t = waited.get(who);
  if (t === undefined) return false;
  waited.set(who, t + dt);
  return true;
}
export const stopWaiting = (who: object) => { waited.delete(who); };
